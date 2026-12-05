import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import type { Agent } from '@ai-office/protocol';
import { loadSceneArt, type SceneArt } from './art';
import { chooseGrid, hitTest, type Grid, type OfficeLayout } from './layout';
import { frameDue, shouldAnimate } from './loop';
import { OfficeSigns } from './OfficeSigns';
import { OfficeRenderer, type SceneLabels } from './renderer';

interface Props {
  agents: readonly Agent[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  labels: SceneLabels;
  ariaLabel: string;
  /** `fit` shows the whole office; `scroll` (phones) fills the width and scrolls down. */
  mode: 'fit' | 'scroll';
  /** The office is hidden (another phone tab is open): stop drawing until it is shown again. */
  paused?: boolean;
  statusLabel: (agent: Agent) => string;
  /** Shown instead of the scene when the device cannot give us a 2D canvas. */
  unavailableText: string;
  /** Shown while the art loads, and when it fails (with a retry button). */
  loadingText: string;
  artFailedText: string;
  retryText: string;
}

interface Size {
  width: number;
  height: number;
  dpr: number;
}

export function OfficeCanvas({
  agents,
  selectedId,
  onSelect,
  labels,
  ariaLabel,
  mode,
  paused = false,
  statusLabel,
  unavailableText,
  loadingText,
  artFailedText,
  retryText,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<OfficeRenderer | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [art, setArt] = useState<SceneArt | null>(null);
  const [artFailed, setArtFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  /** The grid the canvas is sized for (set once the art is in and the buffer is ready). */
  const [configured, setConfigured] = useState<Grid | null>(null);

  useEffect(() => {
    let live = true;
    setArtFailed(false);
    loadSceneArt().then(
      (loaded) => {
        if (live) setArt(loaded);
      },
      (err: unknown) => {
        console.error('Office art failed to load', err);
        if (live) setArtFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [attempt]);

  // The animation loop reads the latest props through a ref so it never has to restart.
  // Updated in a layout effect (not during render) so React can safely re-run renders.
  const hoverId = hover?.id ?? null;
  const frameRef = useRef({ agents, selectedId, hoverId, labels });
  useLayoutEffect(() => {
    frameRef.current = { agents, selectedId, hoverId, labels };
  }, [agents, selectedId, hoverId, labels]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () =>
      setSize({
        width: el.clientWidth,
        height: el.clientHeight,
        dpr: window.devicePixelRatio || 1,
      });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Layout depends only on who sits where (and who is a plain bot), not on statuses. Ids, rooms
  // and kinds are restricted by the protocol to [a-z0-9-], so "@" and "|" are safe separators.
  const seatKey = agents.map((a) => `${a.id}@${a.room}@${a.kind}`).join('|');
  const seats = useMemo(
    () =>
      seatKey === ''
        ? []
        : seatKey.split('|').map((triple) => {
            const [id = '', room = '', kind = ''] = triple.split('@');
            return { id, room, kind };
          }),
    [seatKey],
  );
  const grid = useMemo(() => {
    if (!size || size.width === 0 || size.height === 0) return null;
    return chooseGrid(seats, size, mode);
  }, [seats, size, mode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !grid || !size || !art || failed) return;
    if (!rendererRef.current) {
      try {
        rendererRef.current = new OfficeRenderer(canvas);
      } catch (err) {
        console.error('Office renderer unavailable', err);
        setFailed(true);
        return;
      }
    }
    rendererRef.current.configure(grid.layout, grid.deviceScale, art, grid.cssPerArt);
    canvas.style.width = `${grid.layout.width * grid.cssPerArt}px`;
    canvas.style.height = `${grid.layout.height * grid.cssPerArt}px`;
    setConfigured(grid);
  }, [grid, size, art, failed]);

  useEffect(() => {
    let raf = 0;
    let last = 0;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (!frameDue(t, last)) return;
      last = t;
      const f = frameRef.current;
      rendererRef.current?.draw(f, f.labels, t, motion.matches);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      if (shouldAnimate({ pageHidden: document.hidden, paused })) raf = requestAnimationFrame(loop);
    };
    start();
    document.addEventListener('visibilitychange', start);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', start);
    };
  }, [paused]);

  // Keep the selected desk visible when the office is taller than the area. Runs once the
  // canvas has its buffer and CSS size, so `?select=` on a fresh load lands on the desk.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || !configured || !selectedId) return;
    const desk = configured.layout.seats.get(selectedId);
    if (!desk || wrap.scrollHeight <= wrap.clientHeight) return;
    const centre = (desk.y + desk.h / 2) * configured.cssPerArt;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    wrap.scrollTo({ top: centre - wrap.clientHeight / 2, behavior: still ? 'auto' : 'smooth' });
  }, [selectedId, configured]);

  const toLogical = (e: ReactMouseEvent<HTMLCanvasElement>, layout: OfficeLayout) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * layout.width,
      y: ((e.clientY - rect.top) / rect.height) * layout.height,
      cssX: e.clientX - rect.left,
      cssY: e.clientY - rect.top,
    };
  };

  const hoveredAgent = hover ? agents.find((a) => a.id === hover.id) : undefined;

  if (failed) return <div className="scene__fallback">{unavailableText}</div>;

  return (
    <div ref={wrapRef} className={`office-wrap office-wrap--${mode}`}>
      <div className="office-stage">
        <div className="office-scene">
          <canvas
            ref={canvasRef}
            className="office-canvas"
            role="img"
            aria-label={ariaLabel}
            style={{ cursor: hover ? 'pointer' : 'default' }}
            onPointerMove={(e) => {
              if (!grid || e.pointerType !== 'mouse') return;
              const p = toLogical(e, grid.layout);
              const id = hitTest(grid.layout, p.x, p.y);
              setHover(id ? { id, x: p.cssX, y: p.cssY } : null);
            }}
            onPointerLeave={() => setHover(null)}
            onClick={(e) => {
              if (!grid) return;
              const p = toLogical(e, grid.layout);
              onSelect(hitTest(grid.layout, p.x, p.y));
            }}
          />
          {configured && (
            <OfficeSigns
              layout={configured.layout}
              cssPerArt={configured.cssPerArt}
              agents={agents}
              labels={labels}
              onSelect={onSelect}
              onHover={(id, e) => {
                const rect = canvasRef.current?.getBoundingClientRect();
                if (!id || !e || !rect) return setHover(null);
                setHover({ id, x: e.clientX - rect.left, y: e.clientY - rect.top });
              }}
            />
          )}
          {hover && hoveredAgent && (
            <div
              className="office-tooltip"
              style={{ left: hover.x + 14, top: hover.y + 14 }}
              role="tooltip"
            >
              <strong>{hoveredAgent.name}</strong>
              <span>{statusLabel(hoveredAgent)}</span>
              {hoveredAgent.activity && <em>{hoveredAgent.activity}</em>}
            </div>
          )}
        </div>
      </div>
      {!art && (
        <div className="office-status" role={artFailed ? 'alert' : 'status'}>
          {artFailed ? (
            <div>
              <p>{artFailedText}</p>
              <button
                type="button"
                className="office-status__retry"
                onClick={() => setAttempt((n) => n + 1)}
              >
                {retryText}
              </button>
            </div>
          ) : (
            loadingText
          )}
        </div>
      )}
    </div>
  );
}
