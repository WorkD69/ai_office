/**
 * "Alive" demo data for the public demo (no real names, ids or secrets).
 * It goes through the same protocol helpers as the real worker (diffSnapshots / deriveInbox),
 * so the demo exercises the production code paths.
 *
 * Deterministic: the output depends only on (seed, startMs, the tick timestamps). The wall clock
 * is used by the caller just to pick `startMs`; cron times are UTC, so the timezone of the
 * machine does not matter.
 */
import {
  deriveInbox,
  diffSnapshots,
  FEED_LIMIT,
  PROTOCOL_VERSION,
  type Agent,
  type AgentKind,
  type AgentStatus,
  type CronJob,
  type FeedEvent,
  type Host,
  type OfficeState,
  type Quota,
  type Snapshot,
} from '@ai-office/protocol';

export const DEMO_TICK_MS = 3_000;
const WARMUP_TICKS = 40;
/** Warm-up history is spread over ~30 minutes so the feed shows realistic times. */
const WARMUP_STEP_MS = 45_000;

interface CronSpec {
  id: string;
  name: string;
  times: Array<[number, number]>;
  lastStatus: CronJob['lastStatus'];
  enabled?: boolean;
}

/** Owner-written card text in both demo languages (visitors read English, `?lang=ru` Russian). */
interface Text {
  en: string;
  ru: string;
}

interface CounterSpec {
  label: Text;
  value: number;
  period?: 'day' | 'week';
}

interface AgentSpec {
  id: string;
  name: string;
  role: string;
  room: string;
  kind: AgentKind;
  model: string | null;
  work: string[];
  waitingYou?: string[];
  external?: string[];
  /** Probability per tick of being picked for a state change. */
  activity: number;
  alwaysOffline?: boolean;
  /** A plain bot whose systemd unit has failed: down for the whole demo, with that reason. */
  failedUnit?: string;
  cron?: CronSpec[];
  /** Card fields (stage 1: the collector's manual config). Left out on purpose for one agent. */
  summary?: Text;
  /** Synthetic Telegram username for the «Открыть чат» button. */
  chat?: string;
  counters?: CounterSpec[];
  /** Model calls on the six days before today, for the week usage. */
  callsEarlierThisWeek?: number;
}

const ROSTER: AgentSpec[] = [
  {
    id: 'coordinator',
    name: 'Coordinator',
    role: 'Main assistant: routes tasks, answers in Telegram',
    room: 'hq',
    kind: 'llm',
    model: 'gpt-6-luna',
    activity: 0.55,
    work: [
      'Searching the web for release notes',
      'Summarising a 40-page PDF',
      'Drafting a reply to the owner',
      'Checking calendar for conflicts',
      'Reading a GitHub issue thread',
    ],
    waitingYou: [
      'Approve: run a Python snippet in the sandbox',
      'Approve: save a new skill "weekly-review"',
    ],
    summary: {
      en: 'Single entry point: takes tasks in Telegram and hands them out',
      ru: 'Главный вход: принимает задачи в Telegram и раздаёт их',
    },
    chat: 'example_office_coordinator_bot',
    counters: [
      { label: { en: 'Tasks handled', ru: 'Задач разобрано' }, value: 14, period: 'day' },
      { label: { en: 'Skills saved', ru: 'Навыков сохранено' }, value: 3, period: 'week' },
    ],
    callsEarlierThisWeek: 410,
  },
  {
    id: 'opportunity-hunter',
    name: 'Opportunity Hunter',
    role: 'Scholarships, internships and contests with verified deadlines',
    room: 'opportunities',
    kind: 'llm',
    model: 'gpt-6-luna',
    activity: 0.35,
    work: [
      'Scanning sources, batch A',
      'Verifying deadline quotes against the source',
      'Deduplicating 12 new listings',
      'Writing the evening digest',
    ],
    external: ['Waiting for a slow university website'],
    cron: [
      {
        id: 'scan-a',
        name: 'scan A',
        times: [
          [8, 5],
          [14, 5],
          [20, 5],
        ],
        lastStatus: 'ok',
      },
      {
        id: 'scan-b',
        name: 'scan B',
        times: [
          [8, 20],
          [14, 20],
          [20, 20],
        ],
        lastStatus: 'error',
      },
      { id: 'digest', name: 'daily digest', times: [[22, 0]], lastStatus: 'ok' },
    ],
    summary: {
      en: 'Finds internships and contests, checks deadlines, three scans a day',
      ru: 'Ищет стажировки и конкурсы, проверяет дедлайны, три прохода в день',
    },
    chat: 'example_opportunity_hunter_bot',
    counters: [
      { label: { en: 'Vacancies found', ru: 'Найдено вакансий' }, value: 12, period: 'week' },
      { label: { en: 'Deadlines checked', ru: 'Дедлайнов проверено' }, value: 37, period: 'week' },
      { label: { en: 'Digests sent', ru: 'Дайджестов' }, value: 1, period: 'day' },
    ],
    callsEarlierThisWeek: 260,
  },
  {
    id: 'crypto-analyst',
    name: 'Crypto Analyst',
    role: 'Turns analysts’ posts into tracked entry zones',
    room: 'trading',
    kind: 'llm',
    model: 'gpt-6-luna',
    activity: 0.4,
    work: [
      'Parsing a new post from analyst #2',
      'Reading levels from a chart image',
      'Checking price against entry zones',
      'Updating zone status: BTC 2 of 3 hit',
    ],
    external: ['Waiting on exchange API rate limit'],
    summary: {
      en: 'Turns analysts’ posts into entry zones and watches the price',
      ru: 'Превращает посты аналитиков в зоны входа и следит за ценой',
    },
    chat: 'example_crypto_analyst_bot',
    counters: [
      { label: { en: 'Zones tracked', ru: 'Зон в работе' }, value: 6 },
      { label: { en: 'Zones hit', ru: 'Сработало зон' }, value: 2, period: 'week' },
    ],
    callsEarlierThisWeek: 180,
  },
  {
    id: 'content-writer',
    name: 'Content Writer',
    role: 'Drafts channel posts from the week’s notes',
    room: 'content',
    kind: 'llm',
    model: 'gpt-6-luna',
    activity: 0.3,
    work: ['Outlining a post about the week', 'Picking a cover image', 'Proofreading the draft'],
    external: ['Waiting for the image generation API'],
    summary: {
      en: 'Drafts channel posts from the week’s notes',
      ru: 'Пишет черновики постов для канала по заметкам недели',
    },
    chat: 'example_content_writer_bot',
    callsEarlierThisWeek: 90,
  },
  {
    id: 'community-bot',
    name: 'Community Bot',
    role: 'Game community: nicknames and forum tags',
    room: 'community',
    kind: 'worker',
    model: null,
    activity: 0.3,
    work: ['Handled a /nick command', 'Synced forum tags', 'Welcomed a new member'],
    summary: {
      en: 'Game community helper: nicknames and forum tags',
      ru: 'Помощник игрового сообщества: ники и теги форума',
    },
    chat: 'example_community_helper_bot',
    counters: [{ label: { en: 'Commands', ru: 'Команд' }, value: 48, period: 'day' }],
  },
  {
    id: 'news-worker',
    name: 'News Worker',
    role: 'Collects game news from public channels',
    room: 'community',
    kind: 'worker',
    model: null,
    activity: 0.25,
    work: ['Fetching channel updates', 'Posting a news card'],
    failedUnit: 'news-worker',
    summary: {
      en: 'Collects game news from public channels',
      ru: 'Собирает игровые новости из открытых каналов',
    },
  },
  {
    id: 'watchdog',
    name: 'Watchdog',
    role: 'Server health: disk, RAM, services. No LLM unless something breaks',
    room: 'server',
    kind: 'worker',
    model: null,
    activity: 0.3,
    work: [
      'Disk 73% · RAM ok · all services up',
      'Checked container restarts: none',
      'Rotated logs',
    ],
    summary: {
      en: 'Watches disk, memory and services; writes only when something breaks',
      ru: 'Следит за диском, памятью и службами; пишет, только если что-то сломалось',
    },
    counters: [{ label: { en: 'Alerts', ru: 'Тревог' }, value: 0, period: 'week' }],
  },
  {
    id: 'archivist',
    name: 'Archivist',
    role: 'Daily log of who did what (one model call per day)',
    room: 'server',
    kind: 'worker',
    model: null,
    activity: 0.15,
    work: ['Collecting today’s events', 'Writing the daily log'],
    summary: {
      en: 'Keeps a daily log of who did what',
      ru: 'Ведёт дневной журнал: кто что сделал',
    },
    cron: [{ id: 'daily-log', name: 'daily log', times: [[23, 50]], lastStatus: 'ok' }],
  },
  {
    id: 'claude-code-1',
    name: 'Claude Code #1',
    role: 'Coding agent on the laptop',
    room: 'dev',
    kind: 'dev',
    model: 'claude',
    activity: 0.4,
    work: [
      'Running the test suite',
      'Refactoring the collector',
      'Reviewing a pull request',
      'Fixing a flaky test',
    ],
    waitingYou: ['Approve: git push to a feature branch'],
    summary: {
      en: 'Coding agent on the laptop',
      ru: 'Агент-разработчик на ноутбуке',
    },
  },
  {
    id: 'claude-code-2',
    name: 'Claude Code #2',
    role: 'Second coding session (laptop closed)',
    room: 'dev',
    kind: 'dev',
    model: 'claude',
    activity: 0,
    alwaysOffline: true,
    work: [],
  },
];

interface Runtime {
  status: AgentStatus;
  activity: string | null;
  since: number;
  ticks: number;
  usage: { apiCalls: number; inputTokens: number; outputTokens: number; cacheReadTokens: number };
}

/** Small, fast, seedable PRNG (mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const iso = (ms: number): string => new Date(ms).toISOString();

function occurrence(now: number, times: Array<[number, number]>, direction: 1 | -1): number {
  const candidates: number[] = [];
  for (const dayOffset of [-1, 0, 1]) {
    for (const [h, m] of times) {
      const d = new Date(now);
      d.setUTCDate(d.getUTCDate() + dayOffset);
      d.setUTCHours(h, m, 0, 0);
      candidates.push(d.getTime());
    }
  }
  const filtered = candidates.filter((c) => (direction === 1 ? c > now : c <= now));
  return direction === 1 ? Math.min(...filtered) : Math.max(...filtered);
}

export interface DemoOffice {
  tick(now: number): OfficeState;
}

/** Showcase start: one agent per status, used for screenshots (?demo&showcase). */
const SHOWCASE: Readonly<Record<string, AgentStatus>> = {
  coordinator: 'waiting_you',
  'crypto-analyst': 'error',
  'content-writer': 'waiting_external',
  archivist: 'idle',
  'opportunity-hunter': 'working',
  'community-bot': 'working',
  watchdog: 'working',
  'claude-code-1': 'working',
};

export interface DemoOptions {
  seed?: number;
  /** Start with one agent per status on screen (for screenshots: `?demo&showcase`). */
  showcase?: boolean;
  /** Language of the owner-written card text (descriptions, counter labels). */
  lang?: 'en' | 'ru';
  /** Simulate a dead collector: frozen, old snapshot and `collectorOnline=false` (`?demo&stale`). */
  stale?: boolean;
}

/** Age of the frozen snapshot in stale mode. */
export const STALE_DEMO_AGE_MS = 7 * 60_000;

export function createDemoOffice(
  startMs: number,
  { seed = 7, showcase = false, stale = false, lang = 'en' }: DemoOptions = {},
): DemoOffice {
  const rand = mulberry32(seed);
  const pickOne = <T>(items: readonly T[]): T => items[Math.floor(rand() * items.length)] as T;

  const runtime = new Map<string, Runtime>(
    ROSTER.map((spec) => [
      spec.id,
      {
        status: spec.alwaysOffline ? 'offline' : spec.failedUnit ? 'error' : 'idle',
        activity: spec.failedUnit ? null : (spec.work[0] ?? null),
        since: startMs - 3_600_000,
        ticks: 0,
        usage: { apiCalls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 },
      },
    ]),
  );
  let quota5h = 23;
  let quotaWeek = 41;
  let quota5hReset = startMs + 3 * 3_600_000;
  let prev: Snapshot | null = null;
  let feed: FeedEvent[] = [];

  function advance(now: number): void {
    for (const spec of ROSTER) {
      const rt = runtime.get(spec.id) as Runtime;
      rt.ticks++;
      if (spec.alwaysOffline || spec.failedUnit) continue;
      const stuck = (rt.status === 'waiting_you' && rt.ticks < 7) || (showcase && rt.ticks < 2);
      const failing = rt.status === 'error' && rt.ticks < 5;
      if (stuck || failing || rand() > spec.activity) {
        if (rt.status === 'working') addUsage(spec, rt);
        continue;
      }
      const roll = rand();
      let next: AgentStatus;
      if (rt.status === 'working') {
        if (spec.waitingYou && roll < 0.12) next = 'waiting_you';
        else if (spec.external && roll < 0.22) next = 'waiting_external';
        else if (spec.id === 'crypto-analyst' && roll < 0.27) next = 'error';
        else if (roll < 0.6) next = 'working';
        else next = 'idle';
      } else {
        next = roll < 0.75 ? 'working' : 'idle';
      }
      const activity =
        next === 'waiting_you'
          ? pickOne(spec.waitingYou ?? spec.work)
          : next === 'waiting_external'
            ? pickOne(spec.external ?? spec.work)
            : next === 'error'
              ? 'Exchange API returned 502 three times in a row'
              : next === 'working'
                ? pickOne(spec.work)
                : rt.activity;
      if (next !== rt.status || activity !== rt.activity) {
        rt.status = next;
        rt.activity = activity;
        rt.since = now;
        rt.ticks = 0;
      }
      if (rt.status === 'working') addUsage(spec, rt);
    }

    const busyLlm = ROSTER.filter(
      (s) => s.kind === 'llm' && runtime.get(s.id)?.status === 'working',
    ).length;
    quota5h = Math.min(99, quota5h + busyLlm * 0.35);
    quotaWeek = Math.min(99, quotaWeek + busyLlm * 0.02);
    if (now >= quota5hReset) {
      quota5h = 4;
      quota5hReset = now + 5 * 3_600_000;
    }
  }

  function addUsage(spec: AgentSpec, rt: Runtime): void {
    if (spec.kind !== 'llm') return;
    const calls = 1 + Math.floor(rand() * 3);
    rt.usage.apiCalls += calls;
    rt.usage.inputTokens += calls * (14_000 + Math.floor(rand() * 4_000));
    rt.usage.cacheReadTokens += calls * (12_500 + Math.floor(rand() * 2_000));
    rt.usage.outputTokens += calls * (250 + Math.floor(rand() * 700));
  }

  /** Today plus a fixed, plausible amount for the six days before (same token mix as today). */
  function weekUsage(spec: AgentSpec, rt: Runtime): Runtime['usage'] {
    const calls = spec.callsEarlierThisWeek ?? 0;
    return {
      apiCalls: rt.usage.apiCalls + calls,
      inputTokens: rt.usage.inputTokens + calls * 15_000,
      outputTokens: rt.usage.outputTokens + calls * 600,
      cacheReadTokens: rt.usage.cacheReadTokens + calls * 13_000,
    };
  }

  function snapshot(now: number): Snapshot {
    const agents: Agent[] = ROSTER.map((spec) => {
      const rt = runtime.get(spec.id) as Runtime;
      return {
        id: spec.id,
        name: spec.name,
        role: spec.role,
        room: spec.room,
        kind: spec.kind,
        status: rt.status,
        activity: rt.status === 'offline' ? null : rt.activity,
        lastActivityAt: iso(rt.since),
        model: spec.model,
        usageToday: spec.kind === 'llm' ? { ...rt.usage } : null,
        usageWeek: spec.kind === 'llm' ? weekUsage(spec, rt) : null,
        cron: (spec.cron ?? []).map((c) => ({
          id: c.id,
          name: c.name,
          schedule: c.times
            .map(([h, m]) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`)
            .join(', '),
          enabled: c.enabled ?? true,
          nextRunAt: iso(occurrence(now, c.times, 1)),
          lastRunAt: iso(occurrence(now, c.times, -1)),
          lastStatus: c.lastStatus,
        })),
        // Card fields as the owner wrote them in the collector config; Claude Code #2 has none,
        // so the demo also shows a sparse card.
        summary: spec.summary?.[lang] ?? null,
        chatUrl: spec.chat ? `https://t.me/${spec.chat}` : null,
        counters: (spec.counters ?? []).map((c) => ({
          label: c.label[lang],
          value: c.value,
          ...(c.period ? { period: c.period } : {}),
        })),
        hasPassport: false,
        project: null,
        // Demo lines are free text in English, like Hermes' own activity descriptions; only the
        // failed bot carries a collector reason code (translated by the web app).
        reason: spec.failedUnit ? { code: 'unit_failed', params: { unit: spec.failedUnit } } : null,
      };
    });
    const quota: Quota = {
      provider: 'openai-codex',
      observedAt: iso(now),
      windows: [
        { name: '5h', usedPercent: Math.round(quota5h * 10) / 10, resetsAt: iso(quota5hReset) },
        {
          name: 'week',
          usedPercent: Math.round(quotaWeek * 10) / 10,
          resetsAt: iso(startMs + 4 * 86_400_000),
        },
      ],
    };
    const wobble = Math.sin(now / 20_000);
    const host: Host = {
      memUsedMb: Math.round(1060 + wobble * 25 + rand() * 10),
      memTotalMb: 1967,
      diskUsedPercent: 73,
      load1: Math.round((0.08 + Math.abs(wobble) * 0.3) * 100) / 100,
      services: [
        { name: 'hermes-gateway', active: true },
        { name: 'signals-worker', active: true },
        { name: 'signals-broker', active: true },
        { name: 'community-bot', active: true },
        { name: 'news-worker', active: false },
        { name: 'fail2ban', active: true },
      ],
    };
    return { v: PROTOCOL_VERSION, generatedAt: iso(now), agents, quotas: [quota], host };
  }

  function step(now: number): OfficeState {
    advance(now);
    const next = snapshot(now);
    feed = [...diffSnapshots(prev, next).reverse(), ...feed].slice(0, FEED_LIMIT);
    prev = next;
    return {
      snapshot: next,
      feed,
      inbox: deriveInbox(next),
      collectorOnline: true,
      collectorLastSeenAt: iso(now),
    };
  }

  // Warm up so the feed is not empty on first paint. In stale mode history ends early.
  const historyEnd = stale ? startMs - STALE_DEMO_AGE_MS : startMs;
  for (let i = WARMUP_TICKS; i > 0; i--) step(historyEnd - i * WARMUP_STEP_MS);

  if (showcase) {
    for (const spec of ROSTER) {
      const status = SHOWCASE[spec.id];
      const rt = runtime.get(spec.id) as Runtime;
      if (!status) continue;
      rt.status = status;
      rt.ticks = 0;
      rt.since = startMs - DEMO_TICK_MS;
      rt.activity =
        status === 'waiting_you'
          ? (spec.waitingYou?.[0] ?? null)
          : status === 'waiting_external'
            ? (spec.external?.[0] ?? null)
            : status === 'error'
              ? 'Exchange API returned 502 three times in a row'
              : (spec.work[1] ?? spec.work[0] ?? null);
    }
  }

  if (stale) {
    const frozen = step(historyEnd);
    const offline: OfficeState = { ...frozen, collectorOnline: false };
    return { tick: () => offline };
  }

  return { tick: step };
}
