import { Fragment, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Agent, FeedEvent, Host, OfficeState, Quota } from '@ai-office/protocol';
import { useI18n } from '../i18n';
import { sortFeed } from '../lib/feed';
import { feedText } from '../lib/messages';
import { providerLabel, quotaLeft, quotaLevel, windowLabel } from '../lib/quota';
import {
  emptyText,
  SUMMARY_FEED_LIMIT,
  summaryBlocks,
  summaryDetails,
  summaryServices,
  type SummaryBlock,
} from '../lib/summary';
import { formatRelative } from '../lib/time';
import { serviceView } from '../office/agentView';
import { Inbox } from './Inbox';
import { Meter, RelativeTime } from './common';

interface Props {
  state: OfficeState | null;
  now: number;
  /** Opens an agent's card (inbox items, feed lines, bots). */
  onSelect: (agentId: string) => void;
}

/**
 * «Сводка»: the phone tab and the laptop panel render this same list, in the order of
 * `summaryBlocks` (docs/spec.md: требует тебя → квоты → лента → сервер и «Сервисы»).
 */
export function Summary({ state, now, onSelect }: Props) {
  const snapshot = state?.snapshot ?? null;
  const render: Record<SummaryBlock, () => ReactNode> = {
    inbox: () => <Inbox items={state?.inbox ?? []} now={now} onSelect={onSelect} />,
    quota: () => <QuotaCard quotas={snapshot?.quotas ?? []} now={now} />,
    feed: () => <FeedCard events={state?.feed ?? []} now={now} onSelect={onSelect} />,
    host: () => snapshot?.host && <HostCard host={snapshot.host} />,
    services: () => <ServicesCard agents={snapshot?.agents ?? []} onSelect={onSelect} />,
    details: () => state && <SummaryDetails state={state} />,
  };
  return (
    <>
      {summaryBlocks(state).map((block) => (
        <Fragment key={block}>{render[block]()}</Fragment>
      ))}
    </>
  );
}

export function QuotaCard({ quotas, now }: { quotas: readonly Quota[]; now: number }) {
  const tr = useI18n();
  const { t } = tr;
  const withWindows = quotas.filter((q) => q.windows.length > 0);
  return (
    <section className="card" aria-labelledby="quota-title" data-block="quota">
      <h2 id="quota-title">{t('quota.title')}</h2>
      {withWindows.length === 0 ? (
        <p className="empty">{emptyText(tr, 'quota')}</p>
      ) : (
        // Providers may repeat (the schema allows it), so the index keeps keys unique.
        withWindows.map((q, i) => <QuotaBlock key={`${i}:${q.provider}`} quota={q} now={now} />)
      )}
    </section>
  );
}

function QuotaBlock({ quota, now }: { quota: Quota; now: number }) {
  const tr = useI18n();
  const { t, lang } = tr;
  const provider = providerLabel(quota.provider);
  const rel = (iso: string) => formatRelative(iso, now, lang, t('time.justNow')) ?? '';
  return (
    <div className="quota">
      <h3 className="quota__provider">{provider}</h3>
      <ul className="bars">
        {quota.windows.map((w) => {
          const left = quotaLeft(w.usedPercent);
          const name = windowLabel(tr, w.name);
          return (
            <li key={w.name}>
              <div className="bars__row">
                <span>{name}</span>
                <strong className={`quota__left quota__left--${quotaLevel(left)}`}>
                  {t('quota.left', { left })}
                </strong>
              </div>
              <Meter
                percent={left}
                level={quotaLevel(left)}
                label={t('quota.leftLabel', { window: `${provider}, ${name}` })}
              />
              {w.resetsAt && (
                <span className="bars__hint">{t('quota.resets', { time: rel(w.resetsAt) })}</span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="bars__hint quota__updated">
        {t('quota.updated', { time: rel(quota.observedAt) })}
      </p>
    </div>
  );
}

export function FeedCard({
  events,
  now,
  onSelect,
}: {
  events: readonly FeedEvent[];
  now: number;
  onSelect: (id: string) => void;
}) {
  const tr = useI18n();
  const { t } = tr;
  const [all, setAll] = useState(false);
  const listId = useId();
  const listRef = useRef<HTMLOListElement>(null);
  // Set by a click on «показать все»: focus then moves to the first row it revealed (W3C
  // disclosure pattern), otherwise Tab from the button would skip the rows above it.
  const revealRef = useRef(false);
  const sorted = sortFeed(events);
  const shown = all ? sorted : sorted.slice(0, SUMMARY_FEED_LIMIT);
  useEffect(() => {
    if (!all || !revealRef.current) return;
    revealRef.current = false;
    listRef.current?.querySelector<HTMLElement>(`[data-reveal]`)?.focus();
  }, [all]);
  return (
    <section className="card" aria-labelledby="feed-title" data-block="feed">
      <h2 id="feed-title">{t('feed.title')}</h2>
      {sorted.length === 0 ? (
        <p className="empty">{emptyText(tr, 'feed')}</p>
      ) : (
        <ol className="feed" id={listId} ref={listRef} role="list">
          {shown.map((e, i) => (
            <li
              key={e.id}
              className={`feed__item feed__item--${e.level}`}
              {...(i === SUMMARY_FEED_LIMIT ? { tabIndex: -1, 'data-reveal': '' } : {})}
            >
              {e.agentId ? (
                <button
                  type="button"
                  className="feed__text"
                  onClick={() => onSelect(e.agentId as string)}
                >
                  {feedText(tr, e)}
                </button>
              ) : (
                <span className="feed__text">{feedText(tr, e)}</span>
              )}
              <span className="feed__time">
                <RelativeTime iso={e.at} now={now} />
              </span>
            </li>
          ))}
        </ol>
      )}
      {sorted.length > SUMMARY_FEED_LIMIT && (
        <button
          type="button"
          className="more-btn"
          aria-expanded={all}
          aria-controls={listId}
          onClick={() => {
            revealRef.current = !all;
            setAll(!all);
          }}
        >
          {all ? t('feed.showLess') : t('feed.showAll', { count: sorted.length })}
        </button>
      )}
    </section>
  );
}

/** RAM and disk; exact numbers and the load are under «подробнее». */
export function HostCard({ host }: { host: Host }) {
  const { t } = useI18n();
  const ram = (host.memUsedMb / host.memTotalMb) * 100;
  return (
    <section className="card" aria-labelledby="host-title" data-block="host">
      <h2 id="host-title">{t('host.title')}</h2>
      <ul className="bars">
        <li>
          <div className="bars__row">
            <span>{t('host.ram')}</span>
            <strong>{Math.round(ram)}%</strong>
          </div>
          <Meter percent={ram} label={t('host.ram')} />
        </li>
        <li>
          <div className="bars__row">
            <span>{t('host.disk')}</span>
            <strong>{Math.round(host.diskUsedPercent)}%</strong>
          </div>
          <Meter percent={host.diskUsedPercent} label={t('host.disk')} />
        </li>
      </ul>
    </section>
  );
}

/** Plain bots of the «Сервисы» room: up or down, tap opens the bot's card. */
export function ServicesCard({
  agents,
  onSelect,
}: {
  agents: readonly Agent[];
  onSelect: (id: string) => void;
}) {
  const tr = useI18n();
  const { t } = tr;
  const bots = summaryServices(agents);
  return (
    <section className="card" aria-labelledby="services-title" data-block="services">
      <h2 id="services-title">{t('services.title')}</h2>
      {bots.length === 0 ? (
        <p className="empty">{emptyText(tr, 'services')}</p>
      ) : (
        <ul className="bots" role="list">
          {bots.map((a) => {
            const state = serviceView(a.status, 0, true).state;
            return (
              <li key={a.id}>
                <button
                  type="button"
                  className={`bot bot--${state}`}
                  onClick={() => onSelect(a.id)}
                >
                  <span className={`dot dot--${state}`} aria-hidden="true" />
                  <span className="bot__name">{a.name}</span>
                  <span className="bot__state">{t(`service.${state}`)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/**
 * «Подробнее»: technical facts with Russian labels, collapsed by default. The rows are built only
 * while it is open and only when the state changes, not on every clock tick: a large snapshot has
 * well over a thousand of them.
 */
export function SummaryDetails({
  state,
  initialOpen = false,
}: {
  state: OfficeState;
  initialOpen?: boolean;
}) {
  const tr = useI18n();
  const [open, setOpen] = useState(initialOpen);
  const sections = useMemo(() => (open ? summaryDetails(tr, state) : []), [open, tr, state]);
  return (
    <details
      className="card card-more summary-more"
      data-block="details"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>{tr.t('summary.more')}</summary>
      {sections.map((s) => (
        <section key={s.title} className="summary-more__section">
          <h3>{s.title}</h3>
          <dl className="facts">
            {s.rows.map((r, i) => (
              <Fragment key={`${r.label}-${i}`}>
                <dt>{r.label}</dt>
                <dd className={r.mono ? 'card-more__mono' : undefined}>{r.value}</dd>
              </Fragment>
            ))}
          </dl>
        </section>
      ))}
    </details>
  );
}
