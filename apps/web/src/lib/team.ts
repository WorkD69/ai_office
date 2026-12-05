import type { Agent } from '@ai-office/protocol';
import { roomLabel, type Translator } from '../i18n';
import { serviceView } from '../office/agentView';
import { effectiveRoom, isService } from '../office/layout';
import { statusLine } from './card';

/**
 * The «Команда» tab: everyone in the office as a list to scan. Pure, so the order and the
 * "no Hermes free text in the list" rule are tested.
 */

/** Needs you and errors first, then work in progress, then idle, then offline. */
const STATUS_RANK: Record<Agent['status'], number> = {
  waiting_you: 0,
  error: 1,
  working: 2,
  waiting_external: 3,
  idle: 4,
  offline: 5,
};

const byName = (a: Agent, b: Agent) => a.name.localeCompare(b.name);

export interface TeamGroups {
  /** Agents you can give a task to (desks in the office). */
  agents: Agent[];
  /** Plain bots (room «Сервисы»): down ones first, then by name. */
  bots: Agent[];
}

export function teamGroups(all: readonly Agent[]): TeamGroups {
  const agents = all
    .filter((a) => !isService(a))
    .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || byName(a, b));
  const down = (a: Agent) => (serviceView(a.status, 0, true).state === 'down' ? 0 : 1);
  const bots = all.filter(isService).sort((a, b) => down(a) - down(b) || byName(a, b));
  return { agents, bots };
}

export interface TeamRow {
  /** Russian status plus the collector's translated reason; never Hermes' own text. */
  status: string;
  /** Type · effective room (bots sit in «Сервисы»). */
  meta: string;
  /** One-line description, or null when the owner wrote none. */
  summary: string | null;
}

export function teamRow(tr: Translator, agent: Agent): TeamRow {
  return {
    status: statusLine(tr, agent),
    meta: `${tr.t(`kind.${agent.kind}`)} · ${roomLabel(tr, effectiveRoom(agent))}`,
    summary: agent.summary?.trim() || null,
  };
}
