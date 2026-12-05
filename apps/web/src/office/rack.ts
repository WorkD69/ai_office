/**
 * A server rack for a plain bot in the Services room: our own 16x32 pixel art in the Pixel
 * Agents palette (they ship no rack). Its lights carry the state: green = up, red = down, dark =
 * not reachable; a working bot also blinks its amber activity lights. Pure, so it is tested.
 */
import type { Monitor } from './agentView';
import { BADGE_COLOURS } from './badges';
import { createPixels, parseHex, setPixel, type Pixels } from './pixels';

export const RACK_W = 16;
export const RACK_H = 32;

/** Body keys: O outline, t/T top, F frame, U unit face, v vent, s unit seam, D base. */
const BODY: Readonly<Record<string, string>> = {
  O: '#22202b',
  t: '#9aa0b4',
  T: '#7b8196',
  F: '#4b5064',
  U: '#5d6378',
  v: '#33364a',
  s: '#2c2e3c',
  D: '#3a3e50',
};

export const RACK_LED_COLOURS = {
  ok: BADGE_COLOURS.ok,
  bad: BADGE_COLOURS.bad,
  /** Activity light of a working rack. */
  busy: '#f2b84b',
  dark: '#2c2e3c',
} as const;

/** L = state light, A = activity light (one pair per server unit). */
const UNIT = ['..OFUUUUUUUUFO..', '..OFUvvvvLAUFO..', '..OFUUUUUUUUFO..', '..OFssssssssFO..'];
const UNITS = 4;

const TEMPLATE: readonly string[] = [
  '................',
  '................',
  '..OOOOOOOOOOOO..',
  '..OttttttttttO..',
  '..OTTTTTTTTTTO..',
  '..OOOOOOOOOOOO..',
  '..OFFFFFFFFFFO..',
  ...Array.from({ length: UNITS }, () => UNIT).flat(),
  '..OFFFFFFFFFFO..',
  '..OFDDDDDDDDFO..',
  '..OFDvDvDvDvFO..',
  '..OFDDDDDDDDFO..',
  '..OFFFFFFFFFFO..',
  '..OOOOOOOOOOOO..',
  '..OO........OO..',
  '................',
  '................',
];

const rgba = (hex: string) => [...parseHex(hex), 255];

/** The rack in a state; `on-1..3` differ only in which activity lights are lit. */
export function rackPixels(state: Monitor): Pixels {
  const out = createPixels(RACK_W, RACK_H);
  const frame = state === 'on-2' ? 1 : state === 'on-3' ? 2 : 0;
  const up = state.startsWith('on-');
  let unit = -1;
  TEMPLATE.forEach((row, y) => {
    if (row.includes('L')) unit++;
    for (let x = 0; x < row.length; x++) {
      const key = row[x] as string;
      if (key === '.') continue;
      let colour: string | undefined;
      if (key === 'L') {
        colour = up ? RACK_LED_COLOURS.ok : state === 'error' ? RACK_LED_COLOURS.bad : undefined;
      } else if (key === 'A') {
        colour = up && (unit + frame) % 3 !== 0 ? RACK_LED_COLOURS.busy : undefined;
      } else {
        colour = BODY[key];
      }
      setPixel(out, x, y, rgba(colour ?? RACK_LED_COLOURS.dark));
    }
  });
  return out;
}
