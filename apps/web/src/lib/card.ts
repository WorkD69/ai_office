import { CHAT_URL_PATTERN, type Agent, type CronJob, type Usage } from '@ai-office/protocol';
import type { Translator } from '../i18n';
import type { TelegramWebApp } from '../telegram';
import { reasonText } from './messages';

/**
 * The agent card (docs/design.md, «Карточка агента — нижний лист»): which blocks it shows and
 * in what order. Pure, so the order and the "empty fields are hidden" rule are tested.
 */
export type CardSection = 'head' | 'summary' | 'chat' | 'runs' | 'usage' | 'counters' | 'details';

const ORDER: readonly CardSection[] = [
  'head',
  'summary',
  'chat',
  'runs',
  'usage',
  'counters',
  'details',
];

/** The blocks of an agent's card that have something to show, in the design's order. */
export function cardSections(agent: Agent): CardSection[] {
  const has: Record<CardSection, boolean> = {
    head: true,
    summary: Boolean(agent.summary?.trim()),
    chat: safeChatUrl(agent.chatUrl) !== null,
    runs: (() => {
      const runs = cardRuns(agent);
      return runs.last !== null || runs.next !== null;
    })(),
    usage: cardUsage(agent).length > 0,
    counters: agent.counters.length > 0,
    details: hasDetails(agent),
  };
  return ORDER.filter((s) => has[s]);
}

/**
 * The chat link, checked again on the client (the schema already allows only t.me): the web app
 * opens it on tap, so anything that is not `https://t.me/<username>` is dropped, never opened.
 */
export function safeChatUrl(url: string | null | undefined): string | null {
  return typeof url === 'string' && url.length <= 200 && CHAT_URL_PATTERN.test(url) ? url : null;
}

export type ChatOpenMode = 'telegram' | 'browser';

/**
 * Inside the Mini App a t.me link goes through Telegram (`openTelegramLink`: the chat opens in
 * the client, the office stays); in a browser it is a normal link in a new tab.
 */
export function chatOpenMode(wa: Pick<TelegramWebApp, 'openTelegramLink'> | null): ChatOpenMode {
  return wa && typeof wa.openTelegramLink === 'function' ? 'telegram' : 'browser';
}

/**
 * Opens the chat through Telegram when inside the Mini App. Returns false when the caller should
 * let the browser follow the link itself (outside Telegram, or the link is not a t.me chat).
 */
export function openChatInTelegram(
  url: string,
  wa: Pick<TelegramWebApp, 'openTelegramLink'> | null,
): boolean {
  const safe = safeChatUrl(url);
  if (!safe || !wa || chatOpenMode(wa) !== 'telegram') return false;
  wa.openTelegramLink?.(safe);
  return true;
}

/** The status line of the card: translated status plus the collector's reason, never Hermes text. */
export function statusLine(tr: Translator, agent: Agent): string {
  const status = tr.t(`status.${agent.status}`);
  if (!agent.reason) return status;
  return tr.t('message.withDetail', {
    text: status,
    detail: reasonText(tr, agent.reason.code, agent.reason.params),
  });
}

export interface LastRun {
  at: string;
  job: string;
  status: CronJob['lastStatus'];
}

export interface NextRun {
  at: string;
  job: string;
}

/** The most recent run of any job and the soonest next run of an enabled one. */
export function cardRuns(agent: Pick<Agent, 'cron'>): {
  last: LastRun | null;
  next: NextRun | null;
} {
  let last: LastRun | null = null;
  let next: NextRun | null = null;
  for (const job of agent.cron) {
    if (job.lastRunAt && (!last || Date.parse(job.lastRunAt) > Date.parse(last.at))) {
      last = { at: job.lastRunAt, job: job.name, status: job.lastStatus };
    }
    if (
      job.enabled &&
      job.nextRunAt &&
      (!next || Date.parse(job.nextRunAt) < Date.parse(next.at))
    ) {
      next = { at: job.nextRunAt, job: job.name };
    }
  }
  return { last, next };
}

export interface UsageTile {
  window: 'day' | 'week';
  /** Input plus output tokens. */
  tokens: number;
  calls: number;
}

/**
 * This agent's own usage for the day and the week (not the provider's windows, those are in
 * «Сводка»). A window the collector did not send is left out rather than shown as zero.
 */
export function cardUsage(agent: Pick<Agent, 'usageToday' | 'usageWeek'>): UsageTile[] {
  const tile = (window: UsageTile['window'], u: Usage | null): UsageTile[] =>
    u ? [{ window, tokens: u.inputTokens + u.outputTokens, calls: u.apiCalls }] : [];
  return [...tile('day', agent.usageToday), ...tile('week', agent.usageWeek ?? null)];
}

/** The collector's reason as it came, for «подробнее»: `unit_failed · unit=broker`. */
export function rawReason(agent: Pick<Agent, 'reason'>): string | null {
  if (!agent.reason) return null;
  const params = Object.entries(agent.reason.params).map(([k, v]) => `${k}=${v}`);
  return [agent.reason.code, ...params].join(' · ');
}

/** Hermes' own line (e.g. "calling web_search"), as is; an offline agent's line is stale. */
export function hermesText(agent: Pick<Agent, 'activity' | 'status'>): string | null {
  return agent.status === 'offline' ? null : agent.activity?.trim() || null;
}

/**
 * «Подробнее»: the full description (clamped to two lines above), Hermes' own text, model, token breakdown, the raw reason, role, last activity and
 * the scheduled jobs. Hidden when none of them is there.
 */
export function hasDetails(agent: Agent): boolean {
  return Boolean(
    agent.summary?.trim() ||
    hermesText(agent) ||
    agent.model ||
    agent.usageToday ||
    agent.reason ||
    agent.role.trim() ||
    agent.lastActivityAt ||
    agent.cron.length > 0,
  );
}
