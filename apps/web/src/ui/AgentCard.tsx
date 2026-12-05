import type { HTMLAttributes, MouseEvent, ReactNode, Ref } from 'react';
import type { Agent } from '@ai-office/protocol';
import { roomLabel, useI18n } from '../i18n';
import {
  cardRuns,
  cardSections,
  cardUsage,
  hermesText,
  openChatInTelegram,
  rawReason,
  safeChatUrl,
  statusLine,
} from '../lib/card';
import { formatClock, formatCompact } from '../lib/time';
import { effectiveRoom } from '../office/layout';
import { getTelegram } from '../telegram';
import { RelativeTime, StatusDot } from './common';

interface Props {
  agent: Agent;
  now: number;
  onClose: () => void;
  closeRef?: Ref<HTMLButtonElement>;
  /** Phone sheet: the head doubles as the drag handle, see AgentSheet. */
  headProps?: HTMLAttributes<HTMLDivElement>;
}

/**
 * The agent card's content, shared by the phone bottom sheet and the laptop panel. Order and
 * the "empty fields are hidden" rule come from `cardSections` (docs/design.md).
 */
export function AgentCard({ agent, now, onClose, closeRef, headProps }: Props) {
  const tr = useI18n();
  const { t, lang } = tr;
  const sections = new Set(cardSections(agent));
  const chatUrl = safeChatUrl(agent.chatUrl);
  const runs = cardRuns(agent);
  const usage = cardUsage(agent);

  const openChat = (e: MouseEvent<HTMLAnchorElement>) => {
    if (chatUrl && openChatInTelegram(chatUrl, getTelegram())) e.preventDefault();
  };

  return (
    <>
      <div className="card-head" {...headProps}>
        <StatusDot status={agent.status} />
        <div className="card-head__text">
          <h2 id="card-title">{agent.name}</h2>
          <p className={`card-head__status card-head__status--${agent.status}`}>
            {statusLine(tr, agent)}
          </p>
          <p className="card-head__meta">
            {t(`kind.${agent.kind}`)} · {roomLabel(tr, effectiveRoom(agent))}
          </p>
        </div>
        <button
          ref={closeRef}
          type="button"
          className="icon-btn"
          onClick={onClose}
          aria-label={t('card.close')}
        >
          ×
        </button>
      </div>

      {sections.has('summary') && <p className="card-summary">{agent.summary}</p>}

      {sections.has('chat') && chatUrl && (
        <a
          className="card-chat"
          href={chatUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={openChat}
          aria-label={t('card.openChatLabel', { name: agent.name })}
        >
          {t('card.openChat')}
        </a>
      )}

      {sections.has('runs') && (
        <div className="card-tiles">
          {runs.last && (
            <Tile label={t('card.lastRun')}>
              <span className="card-tile__value">
                <RelativeTime iso={runs.last.at} now={now} />
              </span>
              <span className="card-tile__sub">
                {runs.last.job}
                {runs.last.status && (
                  <>
                    {' · '}
                    <span className={`card-run card-run--${runs.last.status}`}>
                      {t(`cron.${runs.last.status}`)}
                    </span>
                  </>
                )}
              </span>
            </Tile>
          )}
          {runs.next && (
            <Tile label={t('card.nextRun')}>
              <span className="card-tile__value">
                <RelativeTime iso={runs.next.at} now={now} />
              </span>
              <span className="card-tile__sub">
                {runs.next.job} · {formatClock(runs.next.at, lang)}
              </span>
            </Tile>
          )}
        </div>
      )}

      {sections.has('usage') && (
        <section aria-labelledby="card-usage">
          <h3 id="card-usage">{t('card.usage')}</h3>
          <div className="card-tiles">
            {usage.map((u) => (
              <Tile key={u.window} label={t(`card.usage.${u.window}`)}>
                <span className="card-tile__number">{formatCompact(u.tokens, lang)}</span>
                <span className="card-tile__sub">
                  {t('card.usage.caption', { calls: formatCompact(u.calls, lang) })}
                </span>
              </Tile>
            ))}
          </div>
        </section>
      )}

      {sections.has('counters') && (
        <section aria-labelledby="card-counters">
          <h3 id="card-counters">{t('card.counters')}</h3>
          <div className="card-tiles card-tiles--counters">
            {agent.counters.map((c, i) => (
              <Tile key={`${c.label}-${i}`} label={c.label}>
                <span className="card-tile__number">{formatCompact(c.value, lang)}</span>
                {c.period && <span className="card-tile__sub">{t(`card.period.${c.period}`)}</span>}
              </Tile>
            ))}
          </div>
        </section>
      )}

      {sections.has('details') && <Details agent={agent} now={now} />}
    </>
  );
}

function Tile({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="card-tile">
      <span className="card-tile__label">{label}</span>
      {children}
    </div>
  );
}

function Details({ agent, now }: { agent: Agent; now: number }) {
  const { t, lang } = useI18n();
  const said = hermesText(agent);
  const reason = rawReason(agent);
  const u = agent.usageToday;
  const n = (v: number) => formatCompact(v, lang);
  return (
    <details className="card-more">
      <summary>{t('card.more')}</summary>
      <dl className="facts">
        {agent.summary && (
          <>
            <dt>{t('card.summary')}</dt>
            <dd>{agent.summary}</dd>
          </>
        )}
        {said && (
          <>
            <dt>{t('card.activity')}</dt>
            <dd className="card-more__said">{said}</dd>
          </>
        )}
        {agent.model && (
          <>
            <dt>{t('card.model')}</dt>
            <dd>{agent.model}</dd>
          </>
        )}
        {u && (
          <>
            <dt>{t('card.tokensToday')}</dt>
            <dd>
              {t('card.tokensBreakdown', {
                input: n(u.inputTokens),
                output: n(u.outputTokens),
                cache: n(u.cacheReadTokens),
                calls: n(u.apiCalls),
              })}
            </dd>
          </>
        )}
        {reason && (
          <>
            <dt>{t('card.reason')}</dt>
            <dd className="card-more__mono">{reason}</dd>
          </>
        )}
        {agent.role.trim() && (
          <>
            <dt>{t('card.role')}</dt>
            <dd>{agent.role}</dd>
          </>
        )}
        {agent.lastActivityAt && (
          <>
            <dt>{t('card.lastActivity')}</dt>
            <dd>
              <RelativeTime iso={agent.lastActivityAt} now={now} />
            </dd>
          </>
        )}
      </dl>
      {agent.cron.length > 0 && (
        <>
          <h3>{t('card.cron')}</h3>
          <ul className="cron">
            {agent.cron.map((job) => (
              <li key={job.id} className={`cron__job cron__job--${job.lastStatus ?? 'never'}`}>
                <span className="cron__name">{job.name}</span>
                <span className={`cron__status cron__status--${job.lastStatus ?? 'never'}`}>
                  {job.lastStatus ? t(`cron.${job.lastStatus}`) : t('cron.never')}
                </span>
                <span className="cron__schedule">
                  {job.schedule}
                  {!job.enabled && ` · ${t('card.paused')}`}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </details>
  );
}
