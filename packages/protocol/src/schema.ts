import { z } from 'zod';

/** Protocol version. Bump on breaking changes; the worker rejects other versions. */
export const PROTOCOL_VERSION = 2 as const;

/**
 * What a desk occupant is:
 * - `llm`    — an LLM agent (Hermes profile) that spends model quota;
 * - `worker` — a deterministic script / bot (systemd unit), no quota;
 * - `dev`    — a developer-side coding agent (e.g. Claude Code on a laptop).
 */
export const AgentKind = z.enum(['llm', 'worker', 'dev']);
export type AgentKind = z.infer<typeof AgentKind>;

/**
 * Status vocabulary. `waiting_you` is deliberately separate from `waiting_external`:
 * the dashboard's first job is answering "what needs me right now".
 */
export const AgentStatus = z.enum([
  'working',
  'waiting_you',
  'waiting_external',
  'error',
  'idle',
  'offline',
]);
export type AgentStatus = z.infer<typeof AgentStatus>;

const isoDate = z.string().datetime({ offset: true });

export const CronJob = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  schedule: z.string().max(80),
  enabled: z.boolean(),
  nextRunAt: isoDate.nullable(),
  lastRunAt: isoDate.nullable(),
  lastStatus: z.enum(['ok', 'error', 'unknown']).nullable(),
});
export type CronJob = z.infer<typeof CronJob>;

export const Usage = z.object({
  apiCalls: z.number().int().nonnegative(),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  cacheReadTokens: z.number().int().nonnegative(),
});
export type Usage = z.infer<typeof Usage>;

/**
 * Chat links must point at a Telegram username (bots and people alike), optionally with a
 * `start` payload. Nothing else: the web app opens this link on tap. Mirrored by the collector.
 */
export const CHAT_URL_PATTERN =
  /^https:\/\/t\.me\/[A-Za-z0-9_]{5,32}(\?start=[A-Za-z0-9_-]{1,64})?$/;

/**
 * Code points that may not appear in plain text the owner wrote (e.g. `Agent.summary`): C0/C1
 * controls, zero-width and bidi controls, the BOM. The zero-width joiner (U+200D) is allowed:
 * emoji such as a technologist are built with it (variation selectors U+FE0E/U+FE0F are not in
 * the list either). Line breaks never get here: {@link oneLine} turns them into spaces first.
 * Mirrored by `ai_office_collector.sanitize`; both sides check `test/fixtures/plain-text.json`.
 */
const FORBIDDEN_TEXT: ReadonlyArray<readonly [number, number]> = [
  [0x00, 0x1f],
  [0x7f, 0x9f],
  [0x200b, 0x200c],
  [0x200e, 0x200f],
  [0x202a, 0x202e],
  [0x2066, 0x2069],
  [0xfeff, 0xfeff],
];

/** True if `text` has no control, zero-width or bidi characters (see {@link FORBIDDEN_TEXT}). */
export function isPlainText(text: string): boolean {
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (FORBIDDEN_TEXT.some(([lo, hi]) => code >= lo && code <= hi)) return false;
  }
  return true;
}

/** Tabs, line breaks and the Unicode line / paragraph separators, as runs with spaces. */
const LINE_BREAKS = /[\t\n\v\f\r \u2028\u2029]+/g;

/**
 * One line: tabs, line breaks and line / paragraph separators become single spaces, the ends are
 * trimmed. A description stored before the plain-text rule (e.g. "First\nSecond") still parses.
 * Mirrored by `ai_office_collector.sanitize.one_line`.
 */
export function oneLine(text: string): string {
  return text.replace(LINE_BREAKS, ' ').replace(/^ | $/g, '');
}

/** An agent's own number, e.g. "vacancies found this week". */
export const AgentCounter = z.object({
  label: z.string().min(1).max(40),
  value: z.number().finite(),
  period: z.enum(['day', 'week']).optional(),
});
export type AgentCounter = z.infer<typeof AgentCounter>;

/**
 * Why the collector gave an agent its status, as a code the web app translates (i18n). Hermes'
 * own free text stays in `Agent.activity`; these are the collector's fixed reasons. Params:
 * - `gateway_missing` / `gateway_stopped` / `gateway_stale` — none (Hermes gateway state);
 * - `platform_missing`  — `platform` (e.g. "Telegram"): no state for the profile's platform;
 * - `platform_down`     — `platform`, `state` (a {@link PlatformState}, e.g. "disconnected");
 * - `state_db_missing`  — none (the profile has no state.db);
 * - `no_units`          — none (a systemd agent without units);
 * - `unit_failed`       — `unit` (systemd unit name without `.service`);
 * - `unit_down`         — `unit`, `state` (a {@link UnitState}, e.g. "inactive");
 * - `collector_error`   — `error` (exception class name; one broken source).
 * Mirrored by the collector (`ai_office_collector.protocol.REASON_CODES`, checked by a test).
 */
export const ReasonCode = z.enum([
  'gateway_missing',
  'gateway_stopped',
  'gateway_stale',
  'platform_missing',
  'platform_down',
  'state_db_missing',
  'no_units',
  'unit_failed',
  'unit_down',
  'collector_error',
]);
export type ReasonCode = z.infer<typeof ReasonCode>;

/**
 * Values a reason's `state` param can take. The collector maps anything else to `unknown`, so no
 * arbitrary word from the server reaches the feed history. Mirrored by the collector
 * (`PLATFORM_STATES`, `UNIT_STATES`), translated by the web app, both checked by tests.
 */
export const PlatformState = z.enum([
  'connected',
  'connecting',
  'disconnected',
  'error',
  'stopped',
  'unknown',
]);
export type PlatformState = z.infer<typeof PlatformState>;

/** `systemctl is-active` answers, plus `unknown` for anything else or no answer. */
export const UnitState = z.enum([
  'active',
  'inactive',
  'failed',
  'activating',
  'deactivating',
  'reloading',
  'refreshing',
  'maintenance',
  'unknown',
]);
export type UnitState = z.infer<typeof UnitState>;

/** Longest reason parameter value, in UTF-16 units (zod counts them; so does the collector). */
export const REASON_PARAM_MAX = 80;

/**
 * The wire accepts any well-formed code, not only {@link ReasonCode}: the field is additive, so a
 * collector that learns a new reason must not make the whole snapshot invalid for an older
 * Worker. The web app shows a generic phrase for codes it does not know.
 */
export const AgentReason = z
  .object({
    code: z.string().regex(/^[a-z][a-z0-9_]{0,31}$/),
    params: z
      .record(z.string().regex(/^[a-z][A-Za-z0-9]{0,15}$/), z.string().max(REASON_PARAM_MAX))
      .refine((p) => Object.keys(p).length <= 4, { message: 'at most 4 params' }),
  })
  .strict();
export type AgentReason = z.infer<typeof AgentReason>;

export const Agent = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,47}$/),
  name: z.string().min(1).max(40),
  role: z.string().max(80),
  room: z.string().regex(/^[a-z0-9-]{1,32}$/),
  kind: AgentKind,
  status: AgentStatus,
  /**
   * Hermes' own short description of the current activity (e.g. "calling web_search"), shown as
   * is. Never raw message text. The collector's fixed reasons travel in `reason` instead.
   */
  activity: z.string().max(160).nullable(),
  lastActivityAt: isoDate.nullable(),
  model: z.string().max(60).nullable(),
  /** Usage since local midnight (collector timezone). */
  usageToday: Usage.nullable(),
  /**
   * Usage over the last 7 local days (today and the 6 before, collector timezone), same counting
   * as `usageToday`. Optional: an older collector omits it, the card then shows the day only.
   */
  usageWeek: Usage.nullable().default(null),
  cron: z.array(CronJob).max(50),
  // Optional v2 fields: filled from the collector's manual config now, from passports later.
  // A collector that omits them gets the empty value, so parsed agents always have them.
  /** One line of plain text on what the agent is for, e.g. "finds internships, once a day". */
  summary: z
    .string()
    .transform(oneLine)
    .pipe(z.string().max(120).refine(isPlainText, { message: 'summary must be plain text' }))
    .nullable()
    .default(null),
  /** Telegram chat with the agent. Only https://t.me/<username>, see {@link CHAT_URL_PATTERN}. */
  chatUrl: z.string().max(200).regex(CHAT_URL_PATTERN).nullable().default(null),
  counters: z.array(AgentCounter).max(3).default([]),
  hasPassport: z.boolean().default(false),
  project: z.string().max(48).nullable().default(null),
  /** Collector's reason for the status (offline/error), see {@link AgentReason}. */
  reason: AgentReason.nullable().default(null),
});
export type Agent = z.infer<typeof Agent>;

export const QuotaWindow = z.object({
  name: z.string().max(20),
  usedPercent: z.number().min(0).max(100),
  resetsAt: isoDate.nullable(),
});
export type QuotaWindow = z.infer<typeof QuotaWindow>;

export const Quota = z.object({
  provider: z.string().max(40),
  windows: z.array(QuotaWindow).max(4),
  observedAt: isoDate,
});
export type Quota = z.infer<typeof Quota>;

export const HostService = z.object({
  name: z.string().max(80),
  active: z.boolean(),
});

export const Host = z.object({
  memUsedMb: z.number().nonnegative(),
  memTotalMb: z.number().positive(),
  diskUsedPercent: z.number().min(0).max(100),
  load1: z.number().nonnegative(),
  services: z.array(HostService).max(40),
});
export type Host = z.infer<typeof Host>;

/** Full state pushed by the collector. Sanitised: no tokens, chat ids or message bodies. */
export const Snapshot = z.object({
  v: z.literal(PROTOCOL_VERSION),
  generatedAt: isoDate,
  agents: z.array(Agent).max(64),
  /** Model quotas (e.g. Codex now, Claude later), most important first. */
  quotas: z.array(Quota).max(4),
  host: Host.nullable(),
});
export type Snapshot = z.infer<typeof Snapshot>;

/**
 * Feed event codes. The protocol carries a code and parameters; the web app turns them into text
 * in the viewer's language (i18n), so no component has to agree on English wording.
 * - `joined` / `left`  — params `name`;
 * - `status`           — params `name`, `status` (AgentStatus), `activity` only for `working`,
 *                        and the agent's reason if any: `reason` (code) plus the reason params;
 * - `activity`         — params `name`, `activity` (a working agent moved on to something new);
 * - `cron_ran`         — params `name`, `job`, `outcome` ('ok' | 'failed' | 'finished');
 * - `command`          — params `outcome` ('ok' | 'failed'), `detail` (control results, phase 3).
 */
export const FeedCode = z.enum(['joined', 'left', 'status', 'activity', 'cron_ran', 'command']);
export type FeedCode = z.infer<typeof FeedCode>;

/** Parameters of a coded message: short strings or numbers, never message bodies. */
export const MessageParams = z
  .record(z.string().max(32), z.union([z.string().max(240), z.number().finite()]))
  .refine((p) => Object.keys(p).length <= 8, { message: 'at most 8 params' });
export type MessageParams = z.infer<typeof MessageParams>;

const FeedEventBase = z.object({
  id: z.string().max(80),
  at: isoDate,
  agentId: z.string().max(48).nullable(),
  level: z.enum(['info', 'warn', 'error']),
});

/** What protocol v2 produces: a code with its params, never ready-made text. */
export const CodedFeedEvent = FeedEventBase.extend({
  code: FeedCode,
  params: MessageParams,
  text: z.undefined().optional(),
}).strict();

/**
 * Ready-made English text, as protocol v1 stored it. The Durable Object keeps such rows in its
 * feed across the upgrade, so clients must still show `text` for events without a `code`.
 */
export const LegacyFeedEvent = FeedEventBase.extend({
  text: z.string().max(240),
  code: z.undefined().optional(),
  params: z.undefined().optional(),
}).strict();

export const FeedEvent = z.union([CodedFeedEvent, LegacyFeedEvent]);
export type FeedEvent = z.infer<typeof FeedEvent>;

/**
 * "Needs you" item. Derived from a snapshot, so it disappears when the cause is resolved.
 * Params by kind: `approval` / `error` — `name`, optional `activity`; `offline` — `name`;
 * `approval` / `error` / `offline` also carry the agent's reason if any: `reason` (code) plus
 * the reason params (see {@link AgentReason}), in which case `activity` is left out;
 * `cron_failed` — `name`, `job` (one failed job, the agent itself may be fine).
 */
export const InboxKind = z.enum(['approval', 'error', 'cron_failed', 'offline']);
export type InboxKind = z.infer<typeof InboxKind>;

export const InboxItem = z.object({
  id: z.string().max(120),
  agentId: z.string().max(48),
  kind: InboxKind,
  params: MessageParams,
  since: isoDate.nullable(),
});
export type InboxItem = z.infer<typeof InboxItem>;

/** Allow-listed control actions (phase 3). Anything not listed here can never be executed. */
export const CommandAction = z.enum([
  'agent.task',
  'agent.stop',
  'approval.respond',
  'cron.pause',
  'cron.resume',
  'cron.run',
]);
export type CommandAction = z.infer<typeof CommandAction>;

export const Command = z.object({
  id: z.string().uuid(),
  action: CommandAction,
  agentId: z.string().max(48),
  args: z.record(z.string(), z.union([z.string().max(2000), z.number(), z.boolean()])),
  issuedAt: isoDate,
  /** Commands expire quickly; the collector rejects stale or replayed ids. */
  expiresAt: isoDate,
});
export type Command = z.infer<typeof Command>;

// ---- wire messages ----

/** collector -> worker */
export const CollectorMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('snapshot'), snapshot: Snapshot }),
  z.object({ type: z.literal('heartbeat'), at: isoDate }),
  z.object({
    type: z.literal('command_result'),
    commandId: z.string().uuid(),
    ok: z.boolean(),
    detail: z.string().max(500),
  }),
]);
export type CollectorMessage = z.infer<typeof CollectorMessage>;

export const OfficeState = z.object({
  snapshot: Snapshot.nullable(),
  feed: z.array(FeedEvent),
  inbox: z.array(InboxItem),
  collectorOnline: z.boolean(),
  collectorLastSeenAt: isoDate.nullable(),
});
export type OfficeState = z.infer<typeof OfficeState>;

/** worker -> browser */
export const ServerMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('state'), state: OfficeState }),
  z.object({ type: z.literal('event'), event: FeedEvent }),
]);
export type ServerMessage = z.infer<typeof ServerMessage>;

/**
 * worker -> collector. Only `command` exists, and it is not sent yet (phase 3): the relay must
 * still validate the action against its own allow-list and reject expired or replayed ids.
 */
export const WorkerToCollectorMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('command'), command: Command }),
]);
export type WorkerToCollectorMessage = z.infer<typeof WorkerToCollectorMessage>;
