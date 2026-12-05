import { describe, expect, it } from 'vitest';
import {
  COLLECTOR_ONLINE_WINDOW_MS,
  MAX_COLLECTOR_MESSAGE_BYTES,
  SNAPSHOT_STALE_AFTER_MS,
  OfficeState,
  type Agent,
  type Host,
  type Quota,
  type Snapshot,
} from '@ai-office/protocol';
import {
  isSessionExpired,
  OfficeCore,
  restoreSnapshot,
  sameContent,
  SNAPSHOT_RESAVE_MS,
  STATE_REFRESH_MS,
} from '../src/core.js';
import { MemoryOfficeStore } from './memory-store.js';

const T0 = Date.parse('2026-11-19T10:00:00.000Z');

function agent(over: Partial<Agent> = {}): Agent {
  return {
    id: 'coordinator',
    name: 'Coordinator',
    role: 'Main assistant',
    room: 'hq',
    kind: 'llm',
    status: 'idle',
    activity: null,
    lastActivityAt: null,
    model: null,
    usageToday: null,
    usageWeek: null,
    cron: [],
    summary: null,
    chatUrl: null,
    counters: [],
    hasPassport: false,
    project: null,
    reason: null,
    ...over,
  };
}

function snap(agents: Agent[], atMs: number, extra: Partial<Snapshot> = {}): Snapshot {
  return {
    v: 2,
    generatedAt: new Date(atMs).toISOString(),
    agents,
    quotas: [],
    host: null,
    ...extra,
  };
}

function snapshotMsg(agents: Agent[], atMs: number, extra: Partial<Snapshot> = {}): string {
  return JSON.stringify({ type: 'snapshot', snapshot: snap(agents, atMs, extra) });
}

const host = (over: Partial<Host> = {}): Host => ({
  memUsedMb: 1090,
  memTotalMb: 1967,
  diskUsedPercent: 73.2,
  load1: 0.07,
  services: [{ name: 'docker.service', active: true }],
  ...over,
});

const quota = (usedPercent: number, observedAtMs: number): Quota => ({
  provider: 'openai-codex',
  windows: [{ name: '5h', usedPercent, resetsAt: null }],
  observedAt: new Date(observedAtMs).toISOString(),
});

describe('OfficeCore', () => {
  it('turns snapshots into state, feed events and inbox items', () => {
    const core = new OfficeCore(new MemoryOfficeStore());
    expect(core.handleCollectorMessage(snapshotMsg([agent()], T0), T0)).toMatchObject({
      ok: true,
      stateChanged: true,
    });

    const result = core.handleCollectorMessage(
      snapshotMsg([agent({ status: 'waiting_you', activity: 'approve shell command' })], T0 + 5000),
      T0 + 5000,
    );
    expect(result).toMatchObject({ ok: true, stateChanged: true });
    expect(result.ok && result.newEvents.map((e) => [e.code, e.params])).toEqual([
      ['status', { name: 'Coordinator', status: 'waiting_you' }],
    ]);

    const state = core.getState(T0 + 6000);
    expect(state.collectorOnline).toBe(true);
    expect(state.snapshot?.agents[0]?.status).toBe('waiting_you');
    expect(state.inbox.map((i) => [i.kind, i.params])).toEqual([
      ['approval', { name: 'Coordinator', activity: 'approve shell command' }],
    ]);
    expect(state.feed).toHaveLength(1);
  });

  it('does not duplicate feed events when a snapshot is replayed', () => {
    const store = new MemoryOfficeStore();
    const core = new OfficeCore(store);
    core.handleCollectorMessage(snapshotMsg([agent()], T0), T0);
    const changed = snapshotMsg([agent({ status: 'error' })], T0 + 1000);
    core.handleCollectorMessage(changed, T0 + 1000);
    // A fresh core (e.g. after eviction) sees the same message again.
    const revived = new OfficeCore(store);
    revived.handleCollectorMessage(snapshotMsg([agent()], T0), T0 + 2000);
    revived.handleCollectorMessage(changed, T0 + 3000);
    const errors = revived.getState(T0 + 3000).feed.filter((e) => e.params?.status === 'error');
    expect(errors).toHaveLength(1);
  });

  it('throttles storage writes for unchanged snapshots', () => {
    const store = new MemoryOfficeStore();
    const core = new OfficeCore(store);
    core.handleCollectorMessage(snapshotMsg([agent()], T0), T0);
    core.handleCollectorMessage(snapshotMsg([agent()], T0 + 10_000), T0 + 10_000);
    core.handleCollectorMessage(snapshotMsg([agent()], T0 + 20_000), T0 + 20_000);
    expect(store.saves).toBe(1);
    core.handleCollectorMessage(
      snapshotMsg([agent()], T0 + SNAPSHOT_RESAVE_MS),
      T0 + SNAPSHOT_RESAVE_MS,
    );
    expect(store.saves).toBe(2);
  });

  it('survives a restart from persisted state', () => {
    const store = new MemoryOfficeStore();
    new OfficeCore(store).handleCollectorMessage(
      snapshotMsg([agent({ status: 'working' })], T0),
      T0,
    );
    const revived = new OfficeCore(store);
    expect(revived.getState(T0 + 1000).snapshot?.agents[0]?.status).toBe('working');
  });

  it('rejects oversized and invalid messages without touching state', () => {
    const core = new OfficeCore(new MemoryOfficeStore());
    expect(core.handleCollectorMessage('x'.repeat(MAX_COLLECTOR_MESSAGE_BYTES + 1), T0)).toEqual({
      ok: false,
      error: 'too_large',
    });
    expect(core.handleCollectorMessage('not json', T0)).toMatchObject({
      ok: false,
      error: 'invalid',
    });
    expect(
      core.handleCollectorMessage(JSON.stringify({ type: 'exec', cmd: 'rm -rf /' }), T0),
    ).toMatchObject({ ok: false, error: 'invalid' });
    expect(
      core.handleCollectorMessage(JSON.stringify({ type: 'snapshot', snapshot: { v: 2 } }), T0),
    ).toMatchObject({ ok: false, error: 'invalid' });
    expect(
      core.handleCollectorMessage(
        JSON.stringify({ type: 'snapshot', snapshot: { ...snap([], T0), v: 1 } }),
        T0,
      ),
    ).toMatchObject({ ok: false, error: 'invalid' });
    expect(core.getState(T0)).toMatchObject({ snapshot: null, collectorOnline: false, feed: [] });
  });

  it('tracks collector liveness through heartbeats', () => {
    const core = new OfficeCore(new MemoryOfficeStore());
    const hb = (ms: number) =>
      JSON.stringify({ type: 'heartbeat', at: new Date(ms).toISOString() });
    expect(core.handleCollectorMessage(hb(T0), T0)).toEqual({
      ok: true,
      stateChanged: true,
      refreshDue: false,
      newEvents: [],
    });
    expect(core.handleCollectorMessage(hb(T0 + 1000), T0 + 1000)).toEqual({
      ok: true,
      stateChanged: false,
      refreshDue: false,
      newEvents: [],
    });
    expect(core.getState(T0 + 1000 + COLLECTOR_ONLINE_WINDOW_MS).collectorOnline).toBe(true);
    expect(core.getState(T0 + 1001 + COLLECTOR_ONLINE_WINDOW_MS).collectorOnline).toBe(false);
  });

  it('re-sends unchanged state often enough that viewers never see live data as stale', () => {
    const core = new OfficeCore(new MemoryOfficeStore());
    const hb = (ms: number) =>
      JSON.stringify({ type: 'heartbeat', at: new Date(ms).toISOString() });
    expect(core.handleCollectorMessage(snapshotMsg([agent()], T0), T0)).toMatchObject({
      stateChanged: true,
      refreshDue: false,
    });
    // Identical snapshots and heartbeats inside the window: nothing to send.
    expect(core.handleCollectorMessage(hb(T0 + 5000), T0 + 5000)).toMatchObject({
      stateChanged: false,
      refreshDue: false,
    });
    const same = (ms: number) => core.handleCollectorMessage(snapshotMsg([agent()], ms), ms);
    expect(same(T0 + STATE_REFRESH_MS - 1)).toMatchObject({
      stateChanged: false,
      refreshDue: false,
    });
    // Once the window has passed, the identical snapshot is broadcast with its new timestamp.
    const t1 = T0 + STATE_REFRESH_MS;
    expect(same(t1)).toMatchObject({ stateChanged: false, refreshDue: true });
    expect(core.getState(t1).snapshot?.generatedAt).toBe(new Date(t1).toISOString());
    expect(core.getState(t1).collectorLastSeenAt).toBe(new Date(t1).toISOString());
    // The window restarts after each send, also when a heartbeat triggers it.
    expect(same(t1 + 5000)).toMatchObject({ refreshDue: false });
    expect(
      core.handleCollectorMessage(hb(t1 + STATE_REFRESH_MS), t1 + STATE_REFRESH_MS),
    ).toMatchObject({ stateChanged: false, refreshDue: true });
    // Gaps between broadcasts stay well under the client's stale threshold.
    expect(STATE_REFRESH_MS).toBeLessThan(SNAPSHOT_STALE_AFTER_MS);
  });

  it('records command results in the feed', () => {
    const core = new OfficeCore(new MemoryOfficeStore());
    const result = core.handleCollectorMessage(
      JSON.stringify({
        type: 'command_result',
        commandId: '6f1c2a5e-8f0b-4c55-9f43-3b0f0b6d2e11',
        ok: false,
        detail: 'cron job not found',
      }),
      T0,
    );
    expect(result.ok && result.newEvents[0]).toMatchObject({
      level: 'error',
      code: 'command',
      params: { outcome: 'failed', detail: 'cron job not found' },
    });
    expect(result.ok && result.newEvents[0]?.text).toBeUndefined();
  });

  it('reports schema paths, never values, for invalid snapshots', () => {
    const core = new OfficeCore(new MemoryOfficeStore());
    const secret = 'sk-secret-value-that-must-not-be-logged';
    const bad = JSON.stringify({
      type: 'snapshot',
      snapshot: { ...snap([agent({ role: secret.repeat(5) })], T0) },
    });
    const result = core.handleCollectorMessage(bad, T0);
    expect(result.ok).toBe(false);
    if (result.ok || result.error !== 'invalid') throw new Error('expected invalid');
    expect(result.issues).toEqual(['snapshot.agents.0.role: too_big']);
    expect(result.issues.join()).not.toContain('sk-secret');
  });

  it('ignores volatile host/quota noise when deciding whether to persist and broadcast', () => {
    const store = new MemoryOfficeStore();
    const core = new OfficeCore(store);
    core.handleCollectorMessage(
      snapshotMsg([agent()], T0, { host: host(), quotas: [quota(40, T0)] }),
      T0,
    );
    const noisy = core.handleCollectorMessage(
      snapshotMsg([agent()], T0 + 5000, {
        host: host({ memUsedMb: 1100, load1: 0.1, diskUsedPercent: 73.4 }),
        quotas: [quota(40, T0 + 5000)],
      }),
      T0 + 5000,
    );
    expect(noisy).toMatchObject({ ok: true, stateChanged: false });
    expect(store.saves).toBe(1);

    const real = core.handleCollectorMessage(
      snapshotMsg([agent()], T0 + 10_000, {
        host: host({ memUsedMb: 1300 }),
        quotas: [quota(41, T0 + 10_000)],
      }),
      T0 + 10_000,
    );
    expect(real).toMatchObject({ ok: true, stateChanged: true });
    expect(store.saves).toBe(2);
  });

  it('treats a quota percentage change as real content', () => {
    expect(
      sameContent(
        snap([], T0, { quotas: [quota(40, T0)] }),
        snap([], T0 + 1, { quotas: [quota(40, T0 + 1)] }),
      ),
    ).toBe(true);
    expect(
      sameContent(
        snap([], T0, { quotas: [quota(40, T0)] }),
        snap([], T0, { quotas: [quota(45, T0)] }),
      ),
    ).toBe(false);
  });
});

describe('OfficeCore after the protocol v2 upgrade', () => {
  /** A snapshot exactly as protocol v1 stored it in the Durable Object. */
  const v1Snapshot = {
    v: 1,
    generatedAt: new Date(T0).toISOString(),
    agents: [
      {
        id: 'coordinator',
        name: 'Coordinator',
        role: 'Main assistant',
        room: 'hq',
        kind: 'llm',
        status: 'idle',
        activity: null,
        lastActivityAt: null,
        model: null,
        usageToday: null,
        cron: [],
      },
    ],
    quota: quota(40, T0),
    host: null,
  };

  it('restores a snapshot stored by protocol v1 as a v2 snapshot', () => {
    const store = new MemoryOfficeStore({
      snapshot: { snapshot: v1Snapshot, savedAtMs: T0, collectorLastSeenMs: T0 },
    });
    const core = new OfficeCore(store);
    const state = core.getState(T0 + 1000);
    expect(OfficeState.safeParse(state).success).toBe(true);
    expect(state.snapshot).toMatchObject({ v: 2, quotas: [quota(40, T0)] });
    expect(state.snapshot?.agents[0]).toMatchObject({ summary: null, hasPassport: false });

    // The first v2 snapshot is diffed against the restored one, so no event is lost.
    const result = core.handleCollectorMessage(
      snapshotMsg([agent({ status: 'error' })], T0 + 2000),
      T0 + 2000,
    );
    expect(result.ok && result.newEvents.map((e) => e.code)).toEqual(['status']);
  });

  it('restores a stored v2 snapshot whose description has line breaks', () => {
    // Accepted before descriptions had to be one line: the whole snapshot must still load.
    const stored = {
      v: 2,
      generatedAt: new Date(T0).toISOString(),
      agents: [{ ...v1Snapshot.agents[0], summary: 'Первая\nВторая' }],
      quotas: [],
      host: null,
    };
    const store = new MemoryOfficeStore({
      snapshot: { snapshot: stored, savedAtMs: T0, collectorLastSeenMs: T0 },
    });
    const state = new OfficeCore(store).getState(T0 + 1000);
    expect(state.snapshot?.agents[0]?.summary).toBe('Первая Вторая');
    expect(restoreSnapshot(stored)?.agents[0]?.summary).toBe('Первая Вторая');
  });

  it('accepts v2 snapshots with and without the optional status reason', () => {
    const core = new OfficeCore(new MemoryOfficeStore());
    // A v2 collector from before status reasons: no `reason` key at all.
    const { reason: _omitted, ...withoutReason } = agent();
    const first = core.handleCollectorMessage(snapshotMsg([withoutReason as Agent], T0), T0);
    expect(first.ok).toBe(true);
    expect(core.getState(T0).snapshot?.agents[0]?.reason).toBeNull();

    const reason = { code: 'unit_failed', params: { unit: 'broker' } };
    const result = core.handleCollectorMessage(
      snapshotMsg([agent({ status: 'error', reason })], T0 + 1000),
      T0 + 1000,
    );
    expect(result.ok && result.newEvents.map((e) => e.params)).toEqual([
      { name: 'Coordinator', status: 'error', reason: 'unit_failed', unit: 'broker' },
    ]);
    expect(core.getState(T0 + 1000).inbox.map((i) => i.params)).toEqual([
      { name: 'Coordinator', reason: 'unit_failed', unit: 'broker' },
    ]);
  });

  it('starts empty instead of crashing when the stored snapshot is unreadable', () => {
    const store = new MemoryOfficeStore({
      snapshot: { snapshot: { v: 1, agents: 'garbage' }, savedAtMs: T0, collectorLastSeenMs: T0 },
    });
    expect(new OfficeCore(store).getState(T0).snapshot).toBeNull();
  });

  it('keeps showing feed events stored with ready-made text', () => {
    const legacy = {
      id: 'coordinator:status:error:2026-11-19T09:00:00.000Z',
      at: '2026-11-19T09:00:00.000Z',
      agentId: 'coordinator',
      level: 'error' as const,
      text: 'Coordinator hit an error',
    };
    const core = new OfficeCore(new MemoryOfficeStore({ feed: [legacy] }));
    core.handleCollectorMessage(snapshotMsg([agent()], T0), T0);
    core.handleCollectorMessage(snapshotMsg([agent({ status: 'working' })], T0 + 1000), T0 + 1000);
    const state = core.getState(T0 + 1000);
    expect(state.feed.map((e) => e.code ?? e.text)).toEqual(['status', 'Coordinator hit an error']);
    expect(OfficeState.safeParse(state).success).toBe(true);
  });
});

describe('isSessionExpired', () => {
  it('expires at the exact expiry instant and when no expiry is known', () => {
    expect(isSessionExpired(T0 + 1, T0)).toBe(false);
    expect(isSessionExpired(T0, T0)).toBe(true);
    expect(isSessionExpired(null, T0)).toBe(true);
  });
});
