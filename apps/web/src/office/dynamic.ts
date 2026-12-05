/**
 * Per-frame drawing: computers, people, racks, status badges and selection. Room signs and
 * name plates are DOM (signs.ts, OfficeSigns.tsx). All coordinates are art pixels; the caller
 * applies the integer device scale.
 */
import type { AgentStatus } from '@ai-office/protocol';
import { agentView, serviceView } from './agentView';
import type { SceneArt } from './art';
import { BUBBLE_W } from './badges';
import { TILE, type Desk, type Rect } from './layout';

type Ctx = CanvasRenderingContext2D;

export interface SceneAgent {
  id: string;
  name: string;
  status: AgentStatus;
}

/** Interface colours used inside the scene (tokens from styles.css). */
export const INK = {
  /** Hover outline. */
  bubble: '#f4f1ea',
  /** --accent: focus and selection. */
  accent: '#f2b84b',
} as const;

export function px(ctx: Ctx, colour: string, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = colour;
  ctx.fillRect(x, y, w, h);
}

// ---------------------------------------------------------------- desks & people

/** Where the person (a 16x32 frame) is drawn in a desk slot: on the chair, under the computer. */
export function personOrigin(desk: Desk): { x: number; y: number } {
  return { x: desk.x + 2 * TILE, y: desk.y + 2 * TILE - 18 };
}

/** Computer and person of one desk (the desk and chair are in the background). */
export function drawDesk(
  ctx: Ctx,
  desk: Desk,
  agent: SceneAgent,
  look: number,
  art: SceneArt,
  t: number,
  still: boolean,
): void {
  const view = agentView(agent.status, t, still);
  ctx.drawImage(art.monitors[view.monitor], desk.x + 2 * TILE, desk.y);
  const person = art.characters[look % art.characters.length];
  if (!person || view.pose === 'absent') return;
  const frame =
    view.pose === 'hand-up'
      ? person.raised[0]
      : view.pose === 'hand-up-sway'
        ? person.raised[1]
        : person.seated;
  const { x, y } = personOrigin(desk);
  ctx.drawImage(frame, x, y);
}

/** A bot's rack bank: three racks where an agent's desk would stand, lights by state. */
export function drawRack(
  ctx: Ctx,
  desk: Desk,
  agent: SceneAgent,
  art: SceneArt,
  t: number,
  still: boolean,
): void {
  const view = serviceView(agent.status, t, still);
  const rack = art.racks[view.rack];
  for (let i = 1; i <= 3; i++) ctx.drawImage(rack, desk.x + i * TILE, desk.y);
}

/**
 * The "x" of a bot that is down, hung on the middle rack (above it would sit under the plate
 * of the rack bank in the row above).
 */
export function drawRackBadge(ctx: Ctx, desk: Desk, agent: SceneAgent, art: SceneArt): void {
  const view = serviceView(agent.status, 0, true);
  if (!view.badge) return;
  const x = desk.x + Math.floor((desk.w - BUBBLE_W) / 2);
  ctx.drawImage(art.bubbles[view.badge], x, desk.y + 2);
}

/** Status badge beside the head; drawn after every desk so neighbours never hide it. */
export function drawBadge(
  ctx: Ctx,
  desk: Desk,
  agent: SceneAgent,
  look: number,
  art: SceneArt,
  t: number,
  still: boolean,
): void {
  const view = agentView(agent.status, t, still);
  const person = art.characters[look % art.characters.length];
  if (!view.badge || !person) return;
  const { x, y } = personOrigin(desk);
  const headTop = y + person.headTop;
  if (view.badge === 'dot') {
    ctx.drawImage(art.dot, x + 15, headTop + 1);
    return;
  }
  const bubble = art.bubbles[view.badge];
  // Right of the head, clear of the screen; left of it when the right hand is up.
  const bx = view.badge === 'bang' ? x - 10 : x + 15;
  ctx.drawImage(bubble, bx, headTop - 6 - view.lift);
}

// ---------------------------------------------------------------- selection

export function drawSelection(
  ctx: Ctx,
  rect: Rect,
  colour: string,
  t: number,
  strong: boolean,
): void {
  const o = strong ? Math.floor(t / 350) % 2 : 0;
  const x0 = rect.x + 1 - o;
  const y0 = rect.y - 1 - o;
  const x1 = rect.x + rect.w - 2 + o;
  const y1 = rect.y + rect.h - 1 + o;
  const len = 5;
  const th = strong ? 2 : 1;
  ctx.fillStyle = colour;
  for (const [cx, cy, dx, dy] of [
    [x0, y0, 1, 1],
    [x1, y0, -1, 1],
    [x0, y1, 1, -1],
    [x1, y1, -1, -1],
  ] as const) {
    ctx.fillRect(dx > 0 ? cx : cx - len + 1, dy > 0 ? cy : cy - th + 1, len, th);
    ctx.fillRect(dx > 0 ? cx : cx - th + 1, dy > 0 ? cy : cy - len + 1, th, len);
  }
}
