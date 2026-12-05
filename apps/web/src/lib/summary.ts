import type { Agent, OfficeState } from '@ai-office/protocol';
import type { MessageKey, Translator } from '../i18n';
import { rawReason } from './card';
import { providerLabel, windowLabel } from './quota';
import { teamGroups } from './team';

/**
 * The «Сводка» tab (docs/spec.md, docs/design.md): what needs you → quotas → feed → server and
 * «Сервисы», then technical details under «подробнее». Pure, so the order is tested; the phone
 * tab and the laptop panel render the same list.
 */
export type SummaryBlock = 'inbox' | 'quota' | 'feed' | 'host' | 'services' | 'details';

const ORDER: readonly SummaryBlock[] = ['inbox', 'quota', 'feed', 'host', 'services', 'details'];

/**
 * Blocks to show, in order. Empty ones stay (with a short empty text): «Требует тебя» must say
 * that nothing waits. Only blocks without any data source are left out: the server block when
 * the collector sends no host facts, bots and details before the first snapshot.
 */
export function summaryBlocks(state: OfficeState | null): SummaryBlock[] {
  const snapshot = state?.snapshot ?? null;
  const has: Record<SummaryBlock, boolean> = {
    inbox: true,
    quota: true,
    feed: true,
    host: Boolean(snapshot?.host),
    services: snapshot !== null,
    details: snapshot !== null,
  };
  return ORDER.filter((b) => has[b]);
}

/** Plain bots for «Сервисы», down ones first (same order as in «Команда»). */
export function summaryServices(agents: readonly Agent[]): Agent[] {
  return teamGroups(agents).bots;
}

/** Feed lines «Сводка» shows before «показать все». */
export const SUMMARY_FEED_LIMIT = 12;

export interface DetailRow {
  label: string;
  value: string;
  /** Codes and unit names: monospace, shown as they came. */
  mono?: boolean;
}

export interface DetailSection {
  title: string;
  rows: DetailRow[];
}

/** An exact date and time for «подробнее» (relative times are above). */
export function formatExact(iso: string | null, lang: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString(lang, {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

/**
 * «Подробнее» in «Сводка»: raw reason codes, unit names, exact timestamps and host numbers, with
 * Russian labels. Sections with nothing to show are left out.
 */
export function summaryDetails(tr: Translator, state: OfficeState): DetailSection[] {
  const { t, lang } = tr;
  const snapshot = state.snapshot;
  const exact = (iso: string | null) => formatExact(iso, lang) ?? t('details.never');
  const names = new Map((snapshot?.agents ?? []).map((a) => [a.id, a.name]));
  const sections: DetailSection[] = [];

  sections.push({
    title: t('details.data'),
    rows: [
      ...(snapshot
        ? [{ label: t('details.generatedAt'), value: exact(snapshot.generatedAt) }]
        : []),
      { label: t('details.collectorSeen'), value: exact(state.collectorLastSeenAt) },
      {
        label: t('details.collector'),
        value: t(state.collectorOnline ? 'details.online' : 'details.offline'),
      },
    ],
  });

  sections.push({
    title: t('details.inbox'),
    rows: state.inbox.map((item) => ({
      label: names.get(item.agentId) ?? item.agentId,
      value: [
        item.kind,
        ...Object.entries(item.params)
          .filter(([k]) => k !== 'name')
          .map(([k, v]) => `${k}=${v}`),
        ...(item.since ? [t('details.since', { time: exact(item.since) })] : []),
      ].join(' · '),
      mono: true,
    })),
  });

  sections.push({
    title: t('details.reasons'),
    rows: (snapshot?.agents ?? []).flatMap((a) => {
      const raw = rawReason(a);
      return raw ? [{ label: a.name, value: raw, mono: true }] : [];
    }),
  });

  sections.push({
    title: t('details.quotas'),
    rows: (snapshot?.quotas ?? []).flatMap((q) => [
      ...q.windows.map((w) => ({
        label: `${providerLabel(q.provider)} · ${windowLabel(tr, w.name)}`,
        value: [
          t('details.used', { used: w.usedPercent }),
          ...(w.resetsAt ? [t('details.resetsAt', { time: exact(w.resetsAt) })] : []),
        ].join(' · '),
      })),
      {
        label: t('details.quotaSource', { provider: q.provider }),
        value: t('details.observedAt', { time: exact(q.observedAt) }),
        mono: true,
      },
    ]),
  });

  const host = snapshot?.host;
  if (host) {
    const ram = Math.round((host.memUsedMb / host.memTotalMb) * 100);
    sections.push({
      title: t('details.host'),
      rows: [
        {
          label: t('host.ram'),
          value: t('details.ramMb', {
            used: Math.round(host.memUsedMb),
            total: Math.round(host.memTotalMb),
            percent: ram,
          }),
        },
        { label: t('host.disk'), value: t('details.diskUsed', { used: host.diskUsedPercent }) },
        { label: t('details.load'), value: host.load1.toFixed(2) },
      ],
    });
    sections.push({
      title: t('details.units'),
      rows: host.services.map((s) => ({
        label: s.name,
        value: t(s.active ? 'details.unitActive' : 'details.unitInactive'),
        mono: true,
      })),
    });
  }

  return sections.filter((s) => s.rows.length > 0);
}

const EMPTY: Partial<Record<SummaryBlock, MessageKey>> = {
  inbox: 'inbox.empty',
  quota: 'quota.none',
  feed: 'feed.empty',
  services: 'services.empty',
};

/** Text shown in an empty block (blocks without a source are hidden, see {@link summaryBlocks}). */
export function emptyText(tr: Translator, block: SummaryBlock): string | null {
  const key = EMPTY[block];
  return key ? tr.t(key) : null;
}
