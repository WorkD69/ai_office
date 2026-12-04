/** Render-loop rules (ADR 0002): at most 30 frames per second, no frames nobody can see. */
export const FRAME_MS = 1000 / 30;

/**
 * `pageHidden`: the browser tab is in the background. `paused`: the office itself is hidden
 * (another phone tab is open).
 */
export function shouldAnimate({ pageHidden, paused }: { pageHidden: boolean; paused: boolean }) {
  return !pageHidden && !paused;
}

/** A frame is drawn once at least {@link FRAME_MS} passed since the last one. */
export function frameDue(now: number, last: number): boolean {
  return now - last >= FRAME_MS;
}
