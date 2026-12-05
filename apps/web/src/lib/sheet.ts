/** Pulled down this far (CSS px), the bottom sheet closes on release. */
export const SWIPE_CLOSE_PX = 80;
/** A short flick also closes it: at least this far, at least this fast (px per ms). */
export const FLICK_MIN_PX = 24;
export const FLICK_SPEED = 0.5;

/** Does a drag of `dy` px down over `ms` milliseconds close the sheet? Upward drags never do. */
export function swipeCloses(dy: number, ms: number): boolean {
  if (dy >= SWIPE_CLOSE_PX) return true;
  return dy >= FLICK_MIN_PX && ms > 0 && dy / ms >= FLICK_SPEED;
}

/** How far the sheet follows the finger: down freely, up not at all (it is already full). */
export function sheetOffset(dy: number): number {
  return Math.max(0, Math.round(dy));
}
