import type { AgentStatus } from '@ai-office/protocol';
import type { SceneArt } from './art';
import { renderBackground } from './background';
import { animationKey, type ServiceState } from './agentView';
import { assignLooks } from './characters';
import {
  drawActivityBubble,
  drawBadge,
  drawDesk,
  drawRack,
  drawRackBadge,
  drawSelection,
  INK,
  type SceneAgent,
} from './dynamic';
import type { OfficeLayout } from './layout';

export interface SceneLabels {
  room: (roomId: string) => string;
  status: (status: AgentStatus) => string;
  /** "up" / "down" of a plain bot in the Services room. */
  service: (state: ServiceState) => string;
}

export interface SceneFrame {
  agents: readonly SceneAgent[];
  selectedId: string | null;
  hoverId: string | null;
}

/** Owns one canvas: caches the static background and redraws the live layer each frame. */
export class OfficeRenderer {
  private layout: OfficeLayout | null = null;
  private background: HTMLCanvasElement | null = null;
  private art: SceneArt | null = null;
  private looks = new Map<string, number>();
  private scale = 1;
  /** One CSS pixel in art pixels (texts in the canvas are sized in CSS pixels). */
  private u = 1;
  private readonly ctx: CanvasRenderingContext2D;
  /** What the canvas shows now; a frame with the same inputs is skipped. */
  private shown: { frame: SceneFrame | null; labels: SceneLabels | null; anim: string } = {
    frame: null,
    labels: null,
    anim: '',
  };

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2D canvas is not available');
    this.ctx = ctx;
  }

  /** `scale`: device pixels per art pixel; `cssPerArt`: CSS pixels per art pixel on screen. */
  configure(layout: OfficeLayout, scale: number, art: SceneArt, cssPerArt: number): void {
    this.layout = layout;
    this.scale = scale;
    this.u = 1 / cssPerArt;
    this.art = art;
    this.looks = assignLooks([...layout.seats.keys()]);
    this.canvas.width = layout.width * scale;
    this.canvas.height = layout.height * scale;
    this.background = renderBackground(layout, art);
    this.shown = { frame: null, labels: null, anim: '' };
  }

  /**
   * Redraws only when the inputs (data, selection, hover, labels) or a visible animation
   * frame changed. `still` = prefers-reduced-motion: no blinking, swaying or hopping.
   * Returns whether it drew.
   */
  draw(frame: SceneFrame, labels: SceneLabels, t: number, still: boolean): boolean {
    const { layout, background, art, ctx } = this;
    if (!layout || !background || !art) return false;
    const desks: AgentStatus[] = [];
    const racks: AgentStatus[] = [];
    for (const a of frame.agents) {
      const seat = layout.seats.get(a.id);
      if (seat) (seat.slot === 'rack' ? racks : desks).push(a.status);
    }
    const anim = animationKey(desks, frame.selectedId !== null, t, still, racks);
    const prev = this.shown.frame;
    const same =
      prev !== null &&
      prev.agents === frame.agents &&
      prev.selectedId === frame.selectedId &&
      prev.hoverId === frame.hoverId &&
      this.shown.labels === labels &&
      this.shown.anim === anim;
    if (same) return false;
    this.shown = { frame, labels, anim };
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(background, 0, 0);

    const byId = new Map(frame.agents.map((a) => [a.id, a]));
    const seated = layout.rooms.flatMap((room) =>
      room.desks.flatMap((desk) => {
        const agent = byId.get(desk.agentId);
        return agent ? [{ desk, agent, look: this.looks.get(agent.id) ?? 0 }] : [];
      }),
    );

    for (const { desk, agent, look } of seated) {
      if (desk.slot === 'rack') drawRack(ctx, desk, agent, art, t, still);
      else drawDesk(ctx, desk, agent, look, art, t, still);
    }
    // Badges go on top of every desk so a neighbour never hides them. Signs are DOM.
    for (const { desk, agent, look } of seated) {
      if (desk.slot === 'rack') drawRackBadge(ctx, desk, agent, art);
      else drawBadge(ctx, desk, agent, look, art, t, still);
    }

    if (frame.hoverId && frame.hoverId !== frame.selectedId) {
      const desk = layout.seats.get(frame.hoverId);
      if (desk) drawSelection(ctx, desk, INK.bubble, t, false);
    }
    if (frame.selectedId) {
      const desk = layout.seats.get(frame.selectedId);
      const agent = byId.get(frame.selectedId);
      if (desk && agent) {
        drawSelection(ctx, desk, INK.accent, still ? 0 : t, true);
        drawActivityBubble(
          ctx,
          layout,
          desk,
          `${agent.name}: ${agent.activity ?? labels.status(agent.status)}`,
          this.u,
        );
      }
    }
    return true;
  }
}
