import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Agent } from '@ai-office/protocol';
import { releaseAction, sheetOffset, trapFocusIndex } from '../lib/sheet';
import { AgentCard } from './AgentCard';

interface Props {
  agent: Agent;
  now: number;
  onClose: () => void;
}

/** Slide-out time (docs/design.md, «Движение»: 160 ms, ease-in); a fallback if no transitionend. */
const CLOSE_MS = 160;

const FOCUSABLE = 'a[href], button:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

function reducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Phone: the agent card as a bottom sheet over the office, above the tabs. Height by content up
 * to 85 % (CSS); closes by a swipe down on the handle or the head, a tap outside, Esc or ×.
 * While open, Tab stays inside it; on close focus goes back to whatever opened it.
 */
export function AgentSheet({ agent, now, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  // Whatever had focus when the sheet opened (the plate, a list row) gets it back on close.
  const [opener] = useState(() =>
    document.activeElement instanceof HTMLElement && document.activeElement !== document.body
      ? document.activeElement
      : null,
  );
  const [closing, setClosing] = useState(false);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ id: number; y: number; at: number } | null>(null);
  const done = useRef(false);

  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    onClose();
  }, [onClose]);

  const requestClose = useCallback(() => {
    if (reducedMotion()) return finish();
    setClosing(true);
  }, [finish]);

  useEffect(() => {
    if (!closing) return;
    const id = window.setTimeout(finish, CLOSE_MS + 80);
    return () => window.clearTimeout(id);
  }, [closing, finish]);

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return requestClose();
      if (e.key !== 'Tab' || !sheetRef.current) return;
      // Keep Tab inside the sheet: the office and the list behind the backdrop stay unreachable.
      const items = [...sheetRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => el.getClientRects().length > 0,
      );
      const current = items.indexOf(document.activeElement as HTMLElement);
      const next = trapFocusIndex(items.length, current, e.shiftKey);
      if (next === -1) return;
      e.preventDefault();
      items[next]?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [agent.id, requestClose]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (closing || (e.target as HTMLElement).closest('button, a')) return;
    drag.current = { id: e.pointerId, y: e.clientY, at: e.timeStamp };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id === e.pointerId) setOffset(sheetOffset(e.clientY - drag.current.y));
  };
  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (start?.id !== e.pointerId) return;
    drag.current = null;
    setDragging(false);
    const how = e.type === 'pointercancel' ? 'cancel' : 'up';
    if (releaseAction(how, e.clientY - start.y, e.timeStamp - start.at) === 'close') {
      requestClose();
    } else setOffset(0);
  };
  const grip = {
    onPointerDown,
    onPointerMove,
    onPointerUp: onPointerEnd,
    onPointerCancel: onPointerEnd,
  };

  return (
    <>
      <div
        className={`sheet-backdrop${closing ? ' sheet-backdrop--closing' : ''}`}
        onClick={requestClose}
        aria-hidden="true"
      />
      <aside
        ref={sheetRef}
        className={`sheet${closing ? ' sheet--closing' : ''}${dragging ? ' sheet--dragging' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="card-title"
        style={closing ? undefined : offset ? { transform: `translateY(${offset}px)` } : undefined}
        onTransitionEnd={(e) => {
          if (closing && e.target === e.currentTarget && e.propertyName === 'transform') finish();
        }}
      >
        <div className="sheet__grip" {...grip}>
          <span className="sheet__handle" aria-hidden="true" />
        </div>
        <div className="sheet__body">
          <AgentCard
            agent={agent}
            now={now}
            onClose={requestClose}
            closeRef={closeRef}
            headProps={grip}
          />
        </div>
      </aside>
    </>
  );
}
