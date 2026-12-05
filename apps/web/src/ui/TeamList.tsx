import { useRef, type KeyboardEvent } from 'react';
import type { Agent } from '@ai-office/protocol';
import { useI18n } from '../i18n';
import { teamGroups, teamRow } from '../lib/team';
import { serviceView } from '../office/agentView';
import { isService } from '../office/layout';
import { StatusDot } from './common';

interface Props {
  agents: readonly Agent[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/**
 * «Команда»: everyone in the office as compact cards — agents first (needs you and errors on
 * top), then plain bots of the «Сервисы» room. Tap opens the same card as in the office.
 */
export function TeamList({ agents, selectedId, onSelect }: Props) {
  const { t } = useI18n();
  const rootRef = useRef<HTMLElement>(null);
  const groups = teamGroups(agents);

  // Arrow keys move focus between cards of both groups (roving focus without extra state).
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const buttons = [
      ...(rootRef.current?.querySelectorAll<HTMLButtonElement>('button.member') ?? []),
    ];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    const next =
      buttons[(index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length];
    next?.focus();
    e.preventDefault();
  };

  return (
    <section className="card" aria-labelledby="team-title" ref={rootRef} onKeyDown={onKeyDown}>
      <h2 id="team-title">{t('agents.title')}</h2>
      {agents.length === 0 && <p className="empty">{t('team.empty')}</p>}
      {groups.agents.length > 0 && (
        <Group
          id="team-agents"
          title={t('team.agents')}
          list={groups.agents}
          selectedId={selectedId}
          onSelect={onSelect}
        />
      )}
      {groups.bots.length > 0 && (
        <Group
          id="team-bots"
          title={t('team.bots')}
          list={groups.bots}
          selectedId={selectedId}
          onSelect={onSelect}
        />
      )}
    </section>
  );
}

function Group({
  id,
  title,
  list,
  selectedId,
  onSelect,
}: {
  id: string;
  title: string;
  list: readonly Agent[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="team-group" data-group={id}>
      <h3 id={id} className="team-group__title">
        {title} · {list.length}
      </h3>
      <ul className="members" role="list" aria-labelledby={id}>
        {list.map((a) => (
          <li key={a.id}>
            <Member agent={a} selected={a.id === selectedId} onSelect={onSelect} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Member({
  agent,
  selected,
  onSelect,
}: {
  agent: Agent;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const tr = useI18n();
  const row = teamRow(tr, agent);
  // Bots read as up / down (like their rack in «Сервисы»); agents by their status.
  const tone = isService(agent) ? serviceView(agent.status, 0, true).state : agent.status;
  return (
    <button
      type="button"
      className={`member member--${tone}${selected ? ' member--selected' : ''}`}
      aria-pressed={selected}
      onClick={() => onSelect(agent.id)}
    >
      <StatusDot status={agent.status} />
      <span className="member__main">
        <span className="member__name">{agent.name}</span>
        <span className={`member__status member__status--${tone}`}>{row.status}</span>
        <span className="member__meta">{row.meta}</span>
        {row.summary && <span className="member__summary">{row.summary}</span>}
      </span>
    </button>
  );
}
