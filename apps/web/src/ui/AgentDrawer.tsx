import { useEffect, useRef } from 'react';
import type { Agent } from '@ai-office/protocol';
import { AgentCard } from './AgentCard';

interface Props {
  agent: Agent;
  now: number;
  onClose: () => void;
}

/**
 * Laptop: the agent card in the right panel, over «Сводка» (docs/design.md). Same content as the
 * phone sheet; the panel layout itself is redesigned in #8.
 */
export function AgentDrawer({ agent, now, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [agent.id, onClose]);

  return (
    <aside className="drawer" role="dialog" aria-modal="false" aria-labelledby="card-title">
      <AgentCard agent={agent} now={now} onClose={onClose} closeRef={closeRef} />
    </aside>
  );
}
