import { describe, expect, it } from 'vitest';
import type { Agent } from '@ai-office/protocol';
import { createDemoOffice } from '../src/data/demo';
import { createTranslator } from '../src/i18n';
import { teamGroups, teamRow } from '../src/lib/team';

function agent(over: Partial<Agent> = {}): Agent {
  return {
    id: 'scout',
    name: 'Scout',
    role: '',
    room: 'opportunities',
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

const ru = createTranslator('ru');
const names = (list: readonly Agent[]) => list.map((a) => a.name);

describe('teamGroups', () => {
  it('puts needs-you and errors first, then working, idle, offline; ties by name', () => {
    const { agents } = teamGroups([
      agent({ id: 'a', name: 'Off', status: 'offline' }),
      agent({ id: 'b', name: 'Idle', status: 'idle' }),
      agent({ id: 'c', name: 'Busy B', status: 'working' }),
      agent({ id: 'd', name: 'Err', status: 'error' }),
      agent({ id: 'e', name: 'Busy A', status: 'working' }),
      agent({ id: 'f', name: 'Ask', status: 'waiting_you' }),
      agent({ id: 'g', name: 'Ext', status: 'waiting_external' }),
    ]);
    expect(names(agents)).toEqual(['Ask', 'Err', 'Busy A', 'Busy B', 'Ext', 'Idle', 'Off']);
  });

  it('groups plain bots apart from agents, down bots first', () => {
    const { agents, bots } = teamGroups([
      agent({ id: 'w1', name: 'Zeta Bot', kind: 'worker', status: 'working' }),
      agent({ id: 'l1', name: 'Hunter', kind: 'llm', status: 'idle' }),
      agent({ id: 'w2', name: 'Alpha Bot', kind: 'worker', status: 'idle' }),
      agent({ id: 'w3', name: 'News', kind: 'worker', status: 'error' }),
      agent({ id: 'w4', name: 'Gone', kind: 'worker', status: 'offline' }),
      agent({ id: 'd1', name: 'Claude', kind: 'dev', status: 'working' }),
    ]);
    expect(names(agents)).toEqual(['Claude', 'Hunter']);
    expect(names(bots)).toEqual(['Gone', 'News', 'Alpha Bot', 'Zeta Bot']);
  });

  it('keeps every participant of the demo exactly once', () => {
    const start = Date.parse('2026-12-01T10:00:00Z');
    const state = createDemoOffice(start, { showcase: true, lang: 'ru' }).tick(start);
    const all = state.snapshot?.agents ?? [];
    const { agents, bots } = teamGroups(all);
    expect([...agents, ...bots].map((a) => a.id).sort()).toEqual(all.map((a) => a.id).sort());
    expect(bots.every((a) => a.kind === 'worker')).toBe(true);
  });
});

describe('teamRow', () => {
  it('shows the Russian status with the translated reason, type and room', () => {
    const row = teamRow(
      ru,
      agent({
        name: 'News Worker',
        kind: 'worker',
        room: 'content',
        status: 'error',
        reason: { code: 'unit_failed', params: { unit: 'news-worker' } },
        summary: 'Собирает новости раз в час',
      }),
    );
    expect(row).toEqual({
      status: 'Ошибка: служба news-worker упала',
      meta: 'Скрипт / бот · Сервисы',
      summary: 'Собирает новости раз в час',
    });
  });

  it("never shows Hermes' free text and hides an empty description", () => {
    const row = teamRow(
      ru,
      agent({ status: 'working', activity: 'calling web_search', summary: '  ' }),
    );
    expect(row.status).toBe('Работает');
    expect(row.meta).toBe('LLM-агент · Возможности');
    expect(row.summary).toBeNull();
    expect(JSON.stringify(row)).not.toContain('web_search');
  });
});
