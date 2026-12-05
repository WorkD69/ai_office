import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Agent } from '@ai-office/protocol';
import type { DeniedConnection } from './data/live';
import { useOffice } from './data/useOffice';
import { roomLabel, useI18n, type MessageKey } from './i18n';
import { freshness } from './lib/freshness';
import { reasonText } from './lib/messages';
import { formatAge } from './lib/time';
import { serviceView } from './office/agentView';
import { isService } from './office/layout';
import { OfficeCanvas } from './office/OfficeCanvas';
import type { SceneLabels } from './office/renderer';
import { getTelegram, haptic } from './telegram';
import { AgentDrawer } from './ui/AgentDrawer';
import { AgentSheet } from './ui/AgentSheet';
import { AgentList } from './ui/AgentList';
import { useNow } from './ui/common';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { Header } from './ui/Header';
import { Inbox } from './ui/Inbox';
import { PhoneHeader } from './ui/PhoneHeader';
import { Feed, HostCard, QuotaCard } from './ui/Widgets';

/** Phone tabs. «Команда» and «Сводка» hold the existing cards until #7 redesigns them. */
type Tab = 'office' | 'team' | 'summary';
const TABS: readonly Tab[] = ['office', 'team', 'summary'];
const ACTIVE: ReadonlySet<Agent['status']> = new Set([
  'working',
  'waiting_you',
  'waiting_external',
]);

const DENIED_TEXT: Record<DeniedConnection, [MessageKey, MessageKey]> = {
  unauthorized: ['unauthorized.title', 'unauthorized.body'],
  expired: ['expired.title', 'expired.body'],
  not_owner: ['notOwner.title', 'notOwner.body'],
  not_configured: ['notConfigured.title', 'notConfigured.body'],
};

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

export function App() {
  const tr = useI18n();
  const { t } = tr;
  const { mode, connection, state } = useOffice();
  const narrow = useMediaQuery('(max-width: 899px)');
  const now = useNow();
  const [tab, setTab] = useState<Tab>('office');
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get('select'),
  );

  const agents = useMemo(() => state?.snapshot?.agents ?? [], [state]);
  const selected = agents.find((a) => a.id === selectedId) ?? null;

  const select = useCallback((id: string | null) => {
    setSelectedId(id);
    if (id) haptic();
  }, []);
  const close = useCallback(() => setSelectedId(null), []);
  const openTab = useCallback((id: Tab) => {
    setTab(id);
    setSelectedId(null);
  }, []);

  // Telegram's native Back button closes the agent details.
  useEffect(() => {
    const back = getTelegram()?.BackButton;
    if (!back || !selected) return;
    back.show();
    back.onClick(close);
    return () => {
      back.offClick(close);
      back.hide();
    };
  }, [selected, close]);

  const labels = useMemo<SceneLabels>(
    () => ({
      room: (id) => roomLabel(tr, id),
      status: (s) => tr.t(`status.${s}`),
      service: (state) => tr.t(`service.${state}`),
    }),
    [tr],
  );
  // The laptop hover tooltip shows the status and the collector's reason in the viewer's
  // language; Hermes' own text lives in the card under «подробнее» (docs/design.md).
  const sceneAgents = useMemo(
    () =>
      agents.map((a) => ({
        ...a,
        activity: a.reason ? reasonText(tr, a.reason.code, a.reason.params) : null,
      })),
    [agents, tr],
  );

  if (connection in DENIED_TEXT) {
    const [title, body] = DENIED_TEXT[connection as DeniedConnection];
    return (
      <div className="fullscreen-message">
        <div className="card" role="alert">
          <h2>{t(title)}</h2>
          <p>{t(body)}</p>
        </div>
      </div>
    );
  }

  const fresh = freshness(state, now);
  const staleText =
    fresh.kind === 'stale'
      ? t('conn.stale', { age: formatAge(fresh.ageMs, tr.lang) })
      : fresh.kind === 'collector_offline'
        ? fresh.ageMs !== null && fresh.ageMs > 60_000
          ? t('conn.collectorOfflineAge', { age: formatAge(fresh.ageMs, tr.lang) })
          : t('conn.collectorOffline')
        : null;

  const inbox = state?.inbox ?? [];
  const quotas = state?.snapshot?.quotas ?? [];
  const header = narrow ? (
    <PhoneHeader
      connection={connection}
      total={agents.length}
      needsYou={inbox.length}
      quotas={quotas}
      onOpenSummary={() => openTab('summary')}
    />
  ) : (
    <Header
      connection={connection}
      total={agents.length}
      active={agents.filter((a) => ACTIVE.has(a.status)).length}
      needsYou={inbox.length}
    />
  );

  const inboxCard = <Inbox items={inbox} agents={agents} now={now} onSelect={select} />;
  const teamCard = (
    <AgentList agents={agents} selectedId={selectedId} now={now} onSelect={select} />
  );
  const quotaCard = <QuotaCard quotas={quotas} now={now} />;
  const hostCard = <HostCard host={state?.snapshot?.host ?? null} />;
  const widgets = (
    <div className="widgets">
      {quotaCard}
      {hostCard}
    </div>
  );
  const feedCard = <Feed events={state?.feed ?? []} now={now} onSelect={select} />;
  const drawer =
    selected &&
    (narrow ? (
      <AgentSheet key={selected.id} agent={selected} now={now} onClose={close} />
    ) : (
      <AgentDrawer agent={selected} now={now} onClose={close} />
    ));

  const scene = (
    <div className={`scene${staleText ? ' scene--stale' : ''}`} hidden={narrow && tab !== 'office'}>
      {state && !state.snapshot ? (
        <div className="scene__loading" role="status">
          <div>
            <strong>{t('scene.waitingTitle')}</strong>
            {t('scene.waitingBody')}
          </div>
        </div>
      ) : state ? (
        <ErrorBoundary fallback={<div className="scene__fallback">{t('scene.unavailable')}</div>}>
          <OfficeCanvas
            agents={sceneAgents}
            selectedId={selectedId}
            onSelect={select}
            labels={labels}
            ariaLabel={t('scene.label', { count: agents.length })}
            mode={narrow ? 'scroll' : 'fit'}
            paused={narrow && tab !== 'office'}
            statusLabel={(a) =>
              isService(a)
                ? t(`service.${serviceView(a.status, 0, true).state}`)
                : t(`status.${a.status}`)
            }
            unavailableText={t('scene.unavailable')}
            loadingText={t('scene.artLoading')}
            artFailedText={t('scene.artFailed')}
            retryText={t('scene.retry')}
          />
        </ErrorBoundary>
      ) : (
        <div className="scene__loading">{t('conn.connecting')}</div>
      )}
    </div>
  );

  const banners = (
    <>
      {mode === 'demo' && <div className="banner banner--demo">{t('demo.banner')}</div>}
      {staleText && (
        <div className="banner banner--warn" role="alert">
          {staleText}
        </div>
      )}
    </>
  );

  if (narrow) {
    return (
      <div className="app app--narrow">
        {banners}
        {header}
        <main className="phone">
          {scene}
          {tab === 'team' && <div className="phone__page">{teamCard}</div>}
          {tab === 'summary' && (
            <div className="phone__page">
              {inboxCard}
              {quotaCard}
              {feedCard}
              {hostCard}
            </div>
          )}
          {drawer}
        </main>
        <nav className="tabs" aria-label={t('tab.nav')}>
          {TABS.map((id) => (
            <button
              key={id}
              type="button"
              className={`tabs__btn${tab === id ? ' tabs__btn--active' : ''}`}
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => openTab(id)}
            >
              {t(`tab.${id}`)}
              {id === 'summary' && inbox.length > 0 && (
                <span className="badge" aria-label={t('tab.badge', { count: inbox.length })}>
                  {inbox.length}
                </span>
              )}
            </button>
          ))}
        </nav>
      </div>
    );
  }

  return (
    <div className="app app--wide">
      {banners}
      <main className="layout">
        {scene}
        <div className="panel">
          <div className="panel__scroll">
            {header}
            {inboxCard}
            {teamCard}
            {widgets}
            {feedCard}
          </div>
          {drawer}
        </div>
      </main>
    </div>
  );
}
