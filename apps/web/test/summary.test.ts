import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  PROTOCOL_VERSION,
  type Agent,
  type InboxItem,
  type OfficeState,
  type Snapshot,
} from '@ai-office/protocol';
import { createDemoOffice } from '../src/data/demo';
import { createTranslator, I18nContext } from '../src/i18n';
import { inboxText } from '../src/lib/messages';
import { providerLabel, windowLabel } from '../src/lib/quota';
import { emptyText, summaryBlocks, summaryDetails, summaryServices } from '../src/lib/summary';
import { Summary } from '../src/ui/Summary';

const AT = '2026-12-01T10:00:00.000Z';
const NOW = Date.parse(AT);
const ru = createTranslator('ru');

function agent(over: Partial<Agent> = {}): Agent {
  return {
    id: 'hunter',
    name: 'Opportunity Hunter',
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

function snapshot(over: Partial<Snapshot> = {}): Snapshot {
  return {
    v: PROTOCOL_VERSION,
    generatedAt: AT,
    agents: [agent()],
    quotas: [],
    host: null,
    ...over,
  };
}

function office(over: Partial<OfficeState> = {}): OfficeState {
  return {
    snapshot: snapshot(),
    feed: [],
    inbox: [],
    collectorOnline: true,
    collectorLastSeenAt: AT,
    ...over,
  };
}

const HOST = {
  memUsedMb: 1060,
  memTotalMb: 1967,
  diskUsedPercent: 73,
  load1: 0.12,
  services: [
    { name: 'news-worker', active: false },
    { name: 'fail2ban', active: true },
  ],
};

const cronFailed: InboxItem = {
  id: 'cron:hunter:scan-b',
  agentId: 'hunter',
  kind: 'cron_failed',
  params: { name: 'Opportunity Hunter', job: 'scan B' },
  since: AT,
};

function render(state: OfficeState | null): string {
  return renderToStaticMarkup(
    createElement(
      I18nContext.Provider,
      { value: ru },
      createElement(Summary, { state, now: NOW, onSelect: () => {} }),
    ),
  );
}

/** `data-block` values in document order. */
function blocksIn(html: string): string[] {
  return [...html.matchAll(/data-block="(\w+)"/g)].map((m) => m[1] as string);
}

describe('summary blocks', () => {
  it('follow the spec: needs you → quotas → feed → server and services → details', () => {
    const state = office({ snapshot: snapshot({ host: HOST }) });
    const order = ['inbox', 'quota', 'feed', 'host', 'services', 'details'];
    expect(summaryBlocks(state)).toEqual(order);
    expect(blocksIn(render(state))).toEqual(order);
  });

  it('render the same order for the demo office', () => {
    const demo = createDemoOffice(NOW, { showcase: true, lang: 'ru' }).tick(NOW);
    expect(blocksIn(render(demo))).toEqual(summaryBlocks(demo));
    expect(summaryBlocks(demo)).toEqual(['inbox', 'quota', 'feed', 'host', 'services', 'details']);
  });

  it('hide only blocks without a data source', () => {
    expect(summaryBlocks(office())).toEqual(['inbox', 'quota', 'feed', 'services', 'details']);
    expect(summaryBlocks(office({ snapshot: null }))).toEqual(['inbox', 'quota', 'feed']);
    expect(summaryBlocks(null)).toEqual(['inbox', 'quota', 'feed']);
  });
});

describe('summary empty states', () => {
  it('say so in short Russian instead of hiding the block', () => {
    const html = render(office({ snapshot: snapshot({ agents: [] }) }));
    expect(html).toContain('Ничего не ждёт тебя');
    expect(html).toContain('Нет данных о квоте');
    expect(html).toContain('Пока тихо');
    expect(html).toContain('Обычных ботов в офисе нет');
    for (const block of ['inbox', 'quota', 'feed', 'services'] as const) {
      expect(emptyText(ru, block)).toBeTruthy();
    }
  });
});

describe('needs you', () => {
  it('names the failed scheduled job', () => {
    expect(inboxText(ru, cronFailed)).toBe('Opportunity Hunter: задача «scan B» не сработала');
    expect(render(office({ inbox: [cronFailed] }))).toContain(
      'Opportunity Hunter: задача «scan B» не сработала',
    );
  });
});

describe('quotas', () => {
  it('show the provider and window in plain words, as what is left', () => {
    expect(providerLabel('openai-codex')).toBe('Codex');
    expect(providerLabel('anthropic')).toBe('Claude');
    expect(providerLabel('gemini')).toBe('gemini');
    expect(windowLabel(ru, '5h')).toBe('5 часов');
    expect(windowLabel(ru, 'week')).toBe('неделя');
    expect(windowLabel(ru, '30d')).toBe('30d');
    const html = render(
      office({
        snapshot: snapshot({
          quotas: [
            {
              provider: 'openai-codex',
              observedAt: AT,
              windows: [{ name: '5h', usedPercent: 88, resetsAt: '2026-12-01T12:00:00.000Z' }],
            },
          ],
        }),
      }),
    );
    expect(html).toContain('Codex');
    expect(html).toContain('осталось 12%');
    expect(html).toContain('quota__left--bad');
    expect(html).toContain('сброс через 2 ч');
  });
});

describe('services', () => {
  it('list plain bots up or down, down first', () => {
    const bots = summaryServices([
      agent({ id: 'a', name: 'Alpha', kind: 'worker', status: 'idle' }),
      agent({ id: 'n', name: 'News', kind: 'worker', status: 'error' }),
      agent({ id: 'h', name: 'Hunter', kind: 'llm' }),
    ]);
    expect(bots.map((b) => b.name)).toEqual(['News', 'Alpha']);
  });
});

describe('summary details', () => {
  it('hold raw codes, unit names, exact times and host numbers under Russian labels', () => {
    const state = office({
      inbox: [cronFailed],
      snapshot: snapshot({
        host: HOST,
        agents: [
          agent({
            id: 'news',
            name: 'News Worker',
            kind: 'worker',
            status: 'error',
            reason: { code: 'unit_failed', params: { unit: 'news-worker' } },
          }),
        ],
      }),
    });
    const sections = summaryDetails(ru, state);
    const titles = sections.map((s) => s.title);
    expect(titles).toEqual([
      'Данные',
      'Требует тебя: коды',
      'Технические причины статусов',
      'Сервер точно',
      'Службы systemd',
    ]);
    const text = JSON.stringify(sections);
    expect(text).toContain('cron_failed · job=scan B');
    expect(text).toContain('unit_failed · unit=news-worker');
    expect(text).toContain('1060 из 1967 МБ (54%)');
    expect(text).toContain('news-worker');
    expect(text).toContain('не работает');

    const html = render(state);
    expect(html).toMatch(/<details[^>]*data-block="details"[^>]*>/);
    expect(html).not.toMatch(/<details[^>]*open/);
    expect(html).toContain('<summary>Подробнее</summary>');
  });
});
