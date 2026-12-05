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

/**
 * What a finished drag does. Only a real release can close the sheet: `pointercancel` (the
 * browser took the gesture over, a call came in...) always snaps it back.
 */
export function releaseAction(how: 'up' | 'cancel', dy: number, ms: number): 'close' | 'snap-back' {
  return how === 'up' && swipeCloses(dy, ms) ? 'close' : 'snap-back';
}

/**
 * Focus trap for Tab inside the open sheet: the index of the element to focus instead of the
 * browser's next one, or -1 to let the browser move focus (it stays inside). `current` is -1
 * when focus is outside the sheet.
 */
export function trapFocusIndex(count: number, current: number, shift: boolean): number {
  if (count === 0) return -1;
  if (current === -1) return shift ? count - 1 : 0;
  if (shift && current === 0) return count - 1;
  if (!shift && current === count - 1) return 0;
  return -1;
}
