/**
 * Where the DOM signs go over the canvas (docs/design.md, "Табличка «чем занят»"): room signs
 * on the wall band, name plates under each desk or rack, the "up / down" line of a rack. Text is
 * in the DOM so Cyrillic stays crisp and screen readers read it. Pure: boxes are art rectangles
 * times the CSS size of one art pixel, which keeps them on whole device pixels.
 */
import { SIGN_TILES, TILE, type OfficeLayout, type Rect, type SlotKind } from './layout';

/** CSS pixels, relative to the canvas' top-left corner. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface RoomSign {
  roomId: string;
  /** The sign is left-aligned in this row and never grows wider than it. */
  row: Box;
}

export interface SeatSign {
  agentId: string;
  roomId: string;
  slot: SlotKind;
  /** The plate is centred in this row (the last row of the slot) and no wider than it. */
  plate: Box;
  /** Racks only: the "up / down" line on the row above the plate. */
  state: Box | null;
}

/** Full sign heights in CSS px (styles.css); on small scales a sign shrinks to its row. */
export const SIGN_H = { plate: 18, state: 14, room: 18 } as const;
export type SignKind = keyof typeof SIGN_H;

/**
 * Height of a sign in a row `rowHeight` CSS px tall: never taller than the row, so a sign never
 * reaches into a neighbour's slot. `compact` = smaller type and frame (styles.css).
 */
export function signFit(kind: SignKind, rowHeight: number): { height: number; compact: boolean } {
  const full = SIGN_H[kind];
  return rowHeight >= full
    ? { height: full, compact: false }
    : { height: rowHeight, compact: true };
}

/** Margin between a plate and the edges of its slot, in art pixels. */
const PLATE_INSET = 2;

/** Art rectangle of a room's sign row: the lower wall tile, within the tiles kept for it. */
export function signRect(room: Rect): Rect {
  return { x: room.x + 3, y: room.y - TILE, w: SIGN_TILES * TILE - 5, h: TILE };
}

export function signBoxes(
  layout: OfficeLayout,
  cssPerArt: number,
): { rooms: RoomSign[]; seats: SeatSign[] } {
  const box = (r: Rect): Box => ({
    left: r.x * cssPerArt,
    top: r.y * cssPerArt,
    width: r.w * cssPerArt,
    height: r.h * cssPerArt,
  });
  const rooms = layout.rooms.map((room) => ({ roomId: room.id, row: box(signRect(room)) }));
  const seats = layout.rooms.flatMap((room) =>
    room.desks.map((desk) => {
      const row = (index: number): Rect => ({
        x: desk.x + PLATE_INSET,
        y: desk.y + index * TILE,
        w: desk.w - 2 * PLATE_INSET,
        h: TILE,
      });
      const last = desk.h / TILE - 1;
      return {
        agentId: desk.agentId,
        roomId: room.id,
        slot: desk.slot,
        plate: box(row(last)),
        state: desk.slot === 'rack' ? box(row(last - 1)) : null,
      };
    }),
  );
  return { rooms, seats };
}

/** Longest number kept whole at the end of a name ("#1234"); longer ones are cut like text. */
export const TAIL_MAX_DIGITS = 4;
/** Generous width of one character of the 11 px bold tail, in CSS pixels. */
const TAIL_CHAR_PX = 7;

/**
 * Splits a trailing "#N" (with or without a space before it) off a name, so the sign cuts the
 * name by width and keeps the number: "Claude Co… #2", never "Claude Code…" for both #1 and #2.
 * A tail that would take more than a third of the sign (`signWidth`, CSS px) or is longer than
 * {@link TAIL_MAX_DIGITS} digits is not kept: the whole name is then cut at the end.
 */
export function splitNameTail(
  name: string,
  signWidth = Infinity,
): { head: string; tail: string | null } {
  const trimmed = name.trim();
  const match = /^(.*\S)\s*(#\d+)$/u.exec(trimmed);
  const head = match?.[1];
  const tail = match?.[2];
  if (!head || !tail || tail.length - 1 > TAIL_MAX_DIGITS) return { head: trimmed, tail: null };
  if (tail.length * TAIL_CHAR_PX > signWidth / 3) return { head: trimmed, tail: null };
  return { head, tail };
}
