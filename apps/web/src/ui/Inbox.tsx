import type { InboxItem } from '@ai-office/protocol';
import { useI18n } from '../i18n';
import { inboxText } from '../lib/messages';
import { emptyText } from '../lib/summary';
import { RelativeTime } from './common';

interface Props {
  items: readonly InboxItem[];
  now: number;
  onSelect: (agentId: string) => void;
}

const ICON: Record<InboxItem['kind'], string> = {
  approval: '!',
  error: '×',
  offline: '◌',
  cron_failed: '⏱',
};

/** «Требует тебя»: always shown, with an empty text when nothing waits; tap opens the card. */
export function Inbox({ items, now, onSelect }: Props) {
  const tr = useI18n();
  const { t } = tr;
  return (
    <section className="card card--inbox" aria-labelledby="inbox-title" data-block="inbox">
      <h2 id="inbox-title">
        {t('inbox.title')}
        {items.length > 0 && <span className="badge">{items.length}</span>}
      </h2>
      {items.length === 0 ? (
        <p className="empty">✓ {emptyText(tr, 'inbox')}</p>
      ) : (
        <ul className="inbox" role="list">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className={`inbox__item inbox__item--${item.kind}`}
                onClick={() => onSelect(item.agentId)}
              >
                <span className="inbox__icon" aria-hidden="true">
                  {ICON[item.kind]}
                </span>
                <span className="inbox__body">
                  <span className="inbox__title">{inboxText(tr, item)}</span>
                  {item.since && (
                    <span className="inbox__meta">
                      <RelativeTime iso={item.since} now={now} />
                    </span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
