import { describe, expect, it, vi } from 'vitest';
import type { Agent, CronJob } from '@ai-office/protocol';
import { createDemoOffice } from '../src/data/demo';
import { createTranslator } from '../src/i18n';
import {
  cardRuns,
  cardSections,
  cardUsage,
  chatOpenMode,
  hermesText,
  openChatInTelegram,
  rawReason,
  safeChatUrl,
  statusLine,
} from '../src/lib/card';
import {
  releaseAction,
  sheetOffset,
  SWIPE_CLOSE_PX,
  swipeCloses,
  trapFocusIndex,
} from '../src/lib/sheet';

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

function job(over: Partial<CronJob> = {}): CronJob {
  return {
    id: 'scan',
    name: 'scan',
    schedule: '08:05',
    enabled: true,
    nextRunAt: null,
    lastRunAt: null,
    lastStatus: null,
    ...over,
  };
}

const usage = { apiCalls: 12, inputTokens: 1000, outputTokens: 200, cacheReadTokens: 900 };

describe('card sections', () => {
  it('shows only the head for an agent with nothing else to say', () => {
    expect(cardSections(agent())).toEqual(['head']);
  });

  it('keeps the design order when everything is there', () => {
    const full = agent({
      summary: 'Looks for internships, once a day',
      chatUrl: 'https://t.me/example_scout_bot',
      cron: [job({ lastRunAt: '2026-12-01T08:05:00.000Z', lastStatus: 'ok' })],
      usageToday: usage,
      usageWeek: usage,
      counters: [{ label: 'Vacancies found', value: 12, period: 'week' }],
      model: 'gpt-6-luna',
    });
    expect(cardSections(full)).toEqual([
      'head',
      'summary',
      'chat',
      'runs',
      'usage',
      'counters',
      'details',
    ]);
  });

  it('hides empty fields instead of drawing dashes', () => {
    const sparse = agent({ summary: '   ', chatUrl: null, cron: [job({ enabled: false })] });
    expect(cardSections(sparse)).toEqual(['head', 'details']); // a job exists, its list is in details
    expect(cardSections(agent({ cron: [job({ enabled: false })] }))).not.toContain('runs');
  });

  it('never shows a chat button for a link that is not a t.me chat', () => {
    const bad = agent({ chatUrl: 'javascript:alert(1)' });
    expect(cardSections(bad)).not.toContain('chat');
  });
});

describe('chat link', () => {
  it('accepts only https://t.me/<username>', () => {
    expect(safeChatUrl('https://t.me/example_scout_bot')).toBe('https://t.me/example_scout_bot');
    expect(safeChatUrl('https://t.me/example_scout_bot?start=card')).not.toBeNull();
    for (const bad of [
      null,
      undefined,
      '',
      'http://t.me/example_scout_bot',
      'https://t.me.evil.com/example_scout_bot',
      'https://user@t.me/example_scout_bot',
      'https://evil.example/t.me/example_scout_bot',
      'javascript:alert(1)',
      'tg://resolve?domain=example_scout_bot',
    ]) {
      expect(safeChatUrl(bad)).toBeNull();
    }
  });

  it('opens through Telegram inside the Mini App and as a plain link in a browser', () => {
    const openTelegramLink = vi.fn();
    expect(chatOpenMode({ openTelegramLink })).toBe('telegram');
    expect(chatOpenMode({})).toBe('browser');
    expect(chatOpenMode(null)).toBe('browser');

    expect(openChatInTelegram('https://t.me/example_scout_bot', { openTelegramLink })).toBe(true);
    expect(openTelegramLink).toHaveBeenCalledWith('https://t.me/example_scout_bot');
    expect(openChatInTelegram('https://t.me/example_scout_bot', null)).toBe(false);
  });

  it('never hands Telegram a link that is not a t.me chat', () => {
    const openTelegramLink = vi.fn();
    expect(openChatInTelegram('https://evil.example/x_bot', { openTelegramLink })).toBe(false);
    expect(openTelegramLink).not.toHaveBeenCalled();
  });
});

describe('status line and details', () => {
  const ru = createTranslator('ru');

  it('is the translated status plus the reason, never Hermes text', () => {
    expect(statusLine(ru, agent({ status: 'working', activity: 'calling web_search' }))).toBe(
      'Работает',
    );
    const failed = agent({
      kind: 'worker',
      status: 'error',
      reason: { code: 'unit_failed', params: { unit: 'broker' } },
    });
    expect(statusLine(ru, failed)).toBe('Ошибка: служба broker упала');
    expect(rawReason(failed)).toBe('unit_failed · unit=broker');
    expect(rawReason(agent())).toBeNull();
  });

  it('keeps Hermes text for «подробнее», except the stale line of an offline agent', () => {
    expect(hermesText(agent({ status: 'working', activity: 'calling web_search' }))).toBe(
      'calling web_search',
    );
    expect(hermesText(agent({ status: 'offline', activity: 'calling web_search' }))).toBeNull();
    expect(cardSections(agent({ status: 'offline', activity: 'old line' }))).toEqual(['head']);
  });
});

describe('runs and usage', () => {
  it('takes the latest last run and the soonest next run of an enabled job', () => {
    const runs = cardRuns(
      agent({
        cron: [
          job({
            name: 'scan A',
            lastRunAt: '2026-12-01T08:05:00.000Z',
            nextRunAt: '2026-12-01T14:05:00.000Z',
            lastStatus: 'ok',
          }),
          job({
            name: 'scan B',
            lastRunAt: '2026-12-01T08:20:00.000Z',
            nextRunAt: '2026-12-01T14:20:00.000Z',
            lastStatus: 'error',
          }),
          job({ name: 'paused', enabled: false, nextRunAt: '2026-12-01T09:00:00.000Z' }),
        ],
      }),
    );
    expect(runs.last).toEqual({ at: '2026-12-01T08:20:00.000Z', job: 'scan B', status: 'error' });
    expect(runs.next).toEqual({ at: '2026-12-01T14:05:00.000Z', job: 'scan A' });
  });

  it('shows the agent’s own day and week, leaving out a window that was not sent', () => {
    expect(cardUsage(agent({ usageToday: usage, usageWeek: { ...usage, apiCalls: 80 } }))).toEqual([
      { window: 'day', tokens: 1200, calls: 12 },
      { window: 'week', tokens: 1200, calls: 80 },
    ]);
    expect(cardUsage(agent({ usageToday: usage })).map((u) => u.window)).toEqual(['day']);
    expect(cardUsage(agent())).toEqual([]);
  });
});

describe('bottom sheet swipe', () => {
  it('closes after a long pull or a quick flick, never on an upward drag', () => {
    expect(swipeCloses(SWIPE_CLOSE_PX, 2000)).toBe(true);
    expect(swipeCloses(40, 50)).toBe(true); // flick
    expect(swipeCloses(40, 400)).toBe(false); // slow, short
    expect(swipeCloses(10, 5)).toBe(false); // a tap that wobbled
    expect(swipeCloses(-200, 100)).toBe(false);
    expect(sheetOffset(-30)).toBe(0);
    expect(sheetOffset(42.4)).toBe(42);
  });
});

describe('demo cards', () => {
  const START = Date.parse('2026-11-19T10:00:00.000Z');

  it('fill the card for most agents and keep one sparse agent', () => {
    const agents = createDemoOffice(START, { showcase: true, lang: 'ru' }).tick(START).snapshot
      ?.agents;
    const hunter = agents?.find((a) => a.id === 'opportunity-hunter');
    expect(hunter && cardSections(hunter)).toEqual([
      'head',
      'summary',
      'chat',
      'runs',
      'usage',
      'counters',
      'details',
    ]);
    expect(hunter?.summary).toMatch(/^Ищет/);
    expect(hunter?.counters[0]?.label).toBe('Найдено вакансий');
    const sparse = agents?.find((a) => a.id === 'claude-code-2');
    expect(sparse && cardSections(sparse)).toEqual(['head', 'details']);
    expect(agents?.every((a) => a.chatUrl === null || safeChatUrl(a.chatUrl) !== null)).toBe(true);
  });

  it('speaks English to visitors by default', () => {
    const agents = createDemoOffice(START).tick(START).snapshot?.agents;
    expect(agents?.find((a) => a.id === 'opportunity-hunter')?.summary).toMatch(/^Finds/);
  });
});

describe('bottom sheet release and focus', () => {
  it('closes only on a real release, never on pointercancel', () => {
    expect(releaseAction('up', 90, 300)).toBe('close');
    expect(releaseAction('cancel', 90, 300)).toBe('snap-back');
    expect(releaseAction('cancel', 40, 50)).toBe('snap-back');
    expect(releaseAction('up', 10, 300)).toBe('snap-back');
  });

  it('keeps Tab inside the sheet in both directions', () => {
    expect(trapFocusIndex(4, 3, false)).toBe(0); // last -> first
    expect(trapFocusIndex(4, 0, true)).toBe(3); // first -> last (Shift+Tab)
    expect(trapFocusIndex(4, 1, false)).toBe(-1); // inside: the browser moves on
    expect(trapFocusIndex(4, -1, false)).toBe(0); // focus got outside: back in
    expect(trapFocusIndex(4, -1, true)).toBe(3);
    expect(trapFocusIndex(0, -1, false)).toBe(-1);
  });
});

describe('long descriptions', () => {
  it('keep the full text in «подробнее» (the head clamps it to two lines)', () => {
    expect(cardSections(agent({ summary: 'x'.repeat(110) }))).toEqual([
      'head',
      'summary',
      'details',
    ]);
  });
});
