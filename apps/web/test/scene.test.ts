import { describe, expect, it } from 'vitest';
import type { AgentStatus } from '@ai-office/protocol';
import { agentView, serviceView } from '../src/office/agentView';
import { BADGE_COLOURS } from '../src/office/badges';
import {
  chooseGrid,
  effectiveRoom,
  hitTest,
  layoutOffice,
  LOUNGE,
  planRooms,
  ROOM_TILES,
  ROOM_TILES_WIDE,
  SERVICES_ROOM,
  SIGN_TILES,
  TILE,
  WALL_TILES,
  type Placeable,
} from '../src/office/layout';
import { createTranslator, roomLabel } from '../src/i18n';
import { getPixel } from '../src/office/pixels';
import { RACK_H, RACK_LED_COLOURS, RACK_W, rackPixels } from '../src/office/rack';
import { roomTheme } from '../src/office/rooms';
import { signBoxes, signFit, splitNameTail, type SignKind } from '../src/office/signs';

/** The demo roster with kinds (apps/web/src/data/demo.ts). */
const ROSTER: Placeable[] = [
  { id: 'coordinator', room: 'hq', kind: 'llm' },
  { id: 'opportunity-hunter', room: 'opportunities', kind: 'llm' },
  { id: 'crypto-analyst', room: 'trading', kind: 'llm' },
  { id: 'content-writer', room: 'content', kind: 'llm' },
  { id: 'community-bot', room: 'community', kind: 'worker' },
  { id: 'news-worker', room: 'community', kind: 'worker' },
  { id: 'watchdog', room: 'server', kind: 'worker' },
  { id: 'archivist', room: 'server', kind: 'worker' },
  { id: 'claude-code-1', room: 'dev', kind: 'dev' },
  { id: 'claude-code-2', room: 'dev', kind: 'dev' },
];
const BOTS = ROSTER.filter((a) => a.kind === 'worker').map((a) => a.id);

describe('Services room: plain bots are not at desks', () => {
  it('puts every plain bot into the Services room, which comes last', () => {
    const plans = planRooms([...ROSTER, { id: 'z', room: LOUNGE, kind: 'llm' }]);
    expect(plans.map((p) => p.id)).toEqual([
      'hq',
      'opportunities',
      'trading',
      'dev',
      'content',
      LOUNGE,
      SERVICES_ROOM,
    ]);
    expect(plans.at(-1)?.agentIds).toEqual([...BOTS].sort());
  });

  it('rooms that only held bots disappear; no Services room without bots', () => {
    const ids = planRooms(ROSTER).map((p) => p.id);
    expect(ids).not.toContain('community');
    expect(ids).not.toContain('server');
    const agentsOnly = ROSTER.filter((a) => a.kind !== 'worker');
    expect(planRooms(agentsOnly).map((p) => p.id)).not.toContain(SERVICES_ROOM);
  });

  it('a data room called "services" is a normal room, not the bots room', () => {
    const plans = planRooms([
      { id: 'a', room: 'services', kind: 'llm' },
      { id: 'b', room: 'services', kind: 'worker' },
    ]);
    expect(plans).toEqual([
      { id: 'services', agentIds: ['a'] },
      { id: SERVICES_ROOM, agentIds: ['b'] },
    ]);
  });

  for (const cols of [1, 2, 3, 4]) {
    for (const tiles of [ROOM_TILES, ROOM_TILES_WIDE]) {
      it(`bots get racks, agents get desks (cols=${cols}, room=${tiles})`, () => {
        const layout = layoutOffice(ROSTER, cols, tiles);
        expect(layout.seats.size).toBe(ROSTER.length);
        for (const a of ROSTER) {
          const seat = layout.seats.get(a.id);
          const bot = a.kind === 'worker';
          expect(seat?.slot).toBe(bot ? 'rack' : 'desk');
          expect(seat?.roomId === SERVICES_ROOM).toBe(bot);
        }
        const services = layout.rooms.filter((r) => r.id === SERVICES_ROOM);
        expect(services).toHaveLength(1);
        expect(services[0]?.desks.every((d) => d.slot === 'rack')).toBe(true);
        // The Services room is the last room of the office.
        expect(layout.rooms.at(-1)?.id).toBe(SERVICES_ROOM);
      });
    }
  }

  it('cards and the team list name the room the bot is drawn in', () => {
    expect(effectiveRoom({ room: 'server', kind: 'worker' })).toBe(SERVICES_ROOM);
    expect(effectiveRoom({ room: 'server', kind: 'llm' })).toBe('server');
    expect(effectiveRoom({ room: 'dev', kind: 'dev' })).toBe('dev');
    const ru = createTranslator('ru');
    expect(roomLabel(ru, effectiveRoom({ room: 'server', kind: 'worker' }))).toBe('Сервисы');
  });

  it('a tap on a rack selects its bot', () => {
    const layout = layoutOffice(ROSTER, 2);
    const rack = layout.seats.get('watchdog');
    if (!rack) throw new Error('no rack');
    expect(hitTest(layout, rack.x + rack.w / 2, rack.y + 4)).toBe('watchdog');
  });

  it('has its own floor and accent', () => {
    const theme = roomTheme(SERVICES_ROOM);
    expect(theme).not.toBe(roomTheme('server'));
    expect(theme.floor).not.toEqual(roomTheme('server').floor);
  });

  it('phone 390 px and laptop 1440 px: the office with Services never scrolls sideways', () => {
    const phone = chooseGrid(ROSTER, { width: 390, height: 844, dpr: 3 }, 'scroll');
    expect(phone.layout.width * phone.cssPerArt).toBeLessThanOrEqual(390);
    const laptop = chooseGrid(ROSTER, { width: 1046, height: 873, dpr: 1 }, 'fit');
    expect(laptop.layout.width * laptop.cssPerArt).toBeLessThanOrEqual(1046);
    expect(laptop.layout.height * laptop.cssPerArt).toBeLessThanOrEqual(873);
  });
});

describe('status -> badge on the scene', () => {
  const ALL: AgentStatus[] = [
    'working',
    'waiting_you',
    'waiting_external',
    'error',
    'idle',
    'offline',
  ];

  it('agents: the design table, one badge per status', () => {
    const badges = Object.fromEntries(ALL.map((s) => [s, agentView(s, 0, false).badge]));
    expect(badges).toEqual({
      working: 'dot',
      waiting_you: 'bang',
      waiting_external: 'hourglass',
      error: 'cross',
      idle: null,
      offline: null,
    });
    expect(agentView('offline', 0, false)).toMatchObject({ pose: 'absent', monitor: 'off' });
    expect(agentView('waiting_you', 0, false).pose).toBe('hand-up');
  });

  it('bots: only "up" or "down"; down gets a cross, an offline rack goes dark', () => {
    const states = Object.fromEntries(ALL.map((s) => [s, serviceView(s, 0, false).state]));
    expect(states).toEqual({
      working: 'up',
      waiting_you: 'up',
      waiting_external: 'up',
      error: 'down',
      idle: 'up',
      offline: 'down',
    });
    expect(serviceView('error', 0, false)).toEqual({
      state: 'down',
      rack: 'error',
      badge: 'cross',
    });
    expect(serviceView('offline', 0, false)).toEqual({
      state: 'down',
      rack: 'off',
      badge: 'cross',
    });
    expect(serviceView('idle', 900, false)).toEqual({ state: 'up', rack: 'on-1', badge: null });
  });

  it('a working bot blinks its rack lights; reduced motion keeps them still', () => {
    const frames = [0, 400, 800].map((t) => serviceView('working', t, false).rack);
    expect(frames).toEqual(['on-1', 'on-2', 'on-3']);
    expect(serviceView('working', 400, true).rack).toBe('on-1');
  });

  it('the rack sprite shows the state in its lights', () => {
    const colours = (state: Parameters<typeof rackPixels>[0]) => {
      const p = rackPixels(state);
      expect([p.width, p.height]).toEqual([RACK_W, RACK_H]);
      const seen = new Set<string>();
      for (let y = 0; y < p.height; y++) {
        for (let x = 0; x < p.width; x++) {
          const [r, g, b, a] = getPixel(p, x, y);
          if ((a ?? 0) > 0) seen.add(hex(r, g, b));
        }
      }
      return seen;
    };
    const up = colours('on-1');
    expect(up.has(RACK_LED_COLOURS.ok)).toBe(true);
    expect(up.has(RACK_LED_COLOURS.bad)).toBe(false);
    const error = colours('error');
    expect(error.has(RACK_LED_COLOURS.bad)).toBe(true);
    expect(error.has(RACK_LED_COLOURS.ok)).toBe(false);
    const off = colours('off');
    expect(off.has(RACK_LED_COLOURS.ok) || off.has(RACK_LED_COLOURS.bad)).toBe(false);
    expect(RACK_LED_COLOURS.ok).toBe(BADGE_COLOURS.ok);
    expect(RACK_LED_COLOURS.bad).toBe(BADGE_COLOURS.bad);
  });
});

function hex(...rgb: Array<number | undefined>): string {
  return `#${rgb.map((v) => (v ?? 0).toString(16).padStart(2, '0')).join('')}`;
}

describe('name on the sign: cut by width, the "#N" tail stays', () => {
  it('splits a trailing "#N" off so it never gets cut', () => {
    expect(splitNameTail('Claude Code #2')).toEqual({ head: 'Claude Code', tail: '#2' });
    expect(splitNameTail('Claude Code #12')).toEqual({ head: 'Claude Code', tail: '#12' });
    expect(splitNameTail('Охотник  #3 ')).toEqual({ head: 'Охотник', tail: '#3' });
  });

  it('leaves other names whole', () => {
    expect(splitNameTail('Coordinator')).toEqual({ head: 'Coordinator', tail: null });
    expect(splitNameTail('#2')).toEqual({ head: '#2', tail: null });
    expect(splitNameTail('Bot #2b')).toEqual({ head: 'Bot #2b', tail: null });
  });

  it('keeps the tail without a space too, so #1 and #2 still differ', () => {
    expect(splitNameTail('SyncPaymentsSynchronizer#1')).toEqual({
      head: 'SyncPaymentsSynchronizer',
      tail: '#1',
    });
    expect(splitNameTail('SyncPaymentsSynchronizer#2').tail).toBe('#2');
  });

  it('a tail too long for the sign is cut with the name, never overflows it', () => {
    // A date-like number is not a short "#N": cut at the end like any text.
    expect(splitNameTail('Bot #2026120501', 152)).toEqual({ head: 'Bot #2026120501', tail: null });
    expect(splitNameTail('Bot #1234', 152).tail).toBe('#1234');
    // On a 60.8 px sign even "#123" would take more than a third of it.
    expect(splitNameTail('Bot #123', 60.8).tail).toBeNull();
    expect(splitNameTail('Bot #2', 60.8).tail).toBe('#2');
  });
});

describe('DOM signs over the canvas', () => {
  const viewports = [
    { width: 390, height: 844, dpr: 3, mode: 'scroll' as const },
    { width: 360, height: 740, dpr: 2.625, mode: 'scroll' as const },
    { width: 844, height: 390, dpr: 3, mode: 'scroll' as const },
    { width: 1046, height: 873, dpr: 1, mode: 'fit' as const },
    { width: 1046, height: 873, dpr: 1.25, mode: 'fit' as const },
  ];
  for (const { mode, ...viewport } of viewports) {
    it(`sit on whole device pixels at ${viewport.width}x${viewport.height}@${viewport.dpr}`, () => {
      const grid = chooseGrid(ROSTER, viewport, mode);
      const { rooms, seats } = signBoxes(grid.layout, grid.cssPerArt);
      const boxes = [
        ...rooms.map((r) => r.row),
        ...seats.flatMap((s) => (s.state ? [s.plate, s.state] : [s.plate])),
      ];
      for (const box of boxes) {
        for (const v of [box.left, box.top, box.width, box.height]) {
          const device = v * viewport.dpr;
          expect(Math.abs(device - Math.round(device))).toBeLessThan(1e-6);
        }
      }
    });
  }

  // 300 px at DPR 1.25 is the smallest case: 0.8 CSS px per art pixel, rows of 12.8 px.
  it('no sign is taller than its row, so it never covers a neighbour slot', () => {
    for (const viewport of [
      { width: 300, height: 640, dpr: 1.25 },
      { width: 320, height: 568, dpr: 2 },
      { width: 390, height: 844, dpr: 3 },
    ]) {
      const grid = chooseGrid(ROSTER, viewport, 'scroll');
      const { rooms, seats } = signBoxes(grid.layout, grid.cssPerArt);
      const rows: Array<{ kind: SignKind; height: number }> = [
        ...rooms.map((r) => ({ kind: 'room' as const, height: r.row.height })),
        ...seats.map((s) => ({ kind: 'plate' as const, height: s.plate.height })),
        ...seats.flatMap((s) =>
          s.state ? [{ kind: 'state' as const, height: s.state.height }] : [],
        ),
      ];
      for (const row of rows) {
        expect(signFit(row.kind, row.height).height).toBeLessThanOrEqual(row.height);
      }
    }
    expect(signFit('plate', 12.8)).toEqual({ height: 12.8, compact: true });
    expect(signFit('plate', 32)).toEqual({ height: 18, compact: false });
  });

  it('a plate opens its own agent: it lies in the slot of the agent it names', () => {
    const grid = chooseGrid(ROSTER, { width: 300, height: 640, dpr: 1.25 }, 'scroll');
    const c = grid.cssPerArt;
    for (const s of signBoxes(grid.layout, c).seats) {
      const top = s.plate.top + (s.plate.height - signFit('plate', s.plate.height).height) / 2;
      for (const y of [top, top + signFit('plate', s.plate.height).height - 0.01]) {
        expect(hitTest(grid.layout, (s.plate.left + s.plate.width / 2) / c, y / c)).toBe(s.agentId);
      }
    }
  });

  it('one sign per room on its wall, left of the wall decor; one plate per seat', () => {
    const layout = layoutOffice(ROSTER, 2);
    const c = 2;
    const { rooms, seats } = signBoxes(layout, c);
    expect(rooms.map((r) => r.roomId)).toEqual(layout.rooms.map((r) => r.id));
    for (const [i, room] of layout.rooms.entries()) {
      const row = rooms[i]?.row;
      if (!row) throw new Error('no sign');
      expect(row.top).toBeGreaterThanOrEqual((room.y - WALL_TILES * TILE) * c);
      expect(row.top + row.height).toBeLessThanOrEqual(room.y * c);
      expect(row.left + row.width).toBeLessThanOrEqual((room.x + SIGN_TILES * TILE) * c);
    }
    expect(seats.map((s) => s.agentId).sort()).toEqual(ROSTER.map((a) => a.id).sort());
    for (const s of seats) {
      const desk = layout.seats.get(s.agentId);
      if (!desk) throw new Error('no desk');
      // The plate is on the last row of the slot, within the slot's width.
      expect(s.plate.left).toBeGreaterThanOrEqual(desk.x * c);
      expect(s.plate.left + s.plate.width).toBeLessThanOrEqual((desk.x + desk.w) * c);
      expect(s.plate.top + s.plate.height).toBe((desk.y + desk.h) * c);
      // Only racks get the "up / down" line, right above the plate.
      expect(s.state !== null).toBe(desk.slot === 'rack');
      if (s.state) expect(s.state.top + s.state.height).toBe(s.plate.top);
    }
  });
});
