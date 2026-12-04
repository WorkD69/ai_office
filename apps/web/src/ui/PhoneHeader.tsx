import type { Quota } from '@ai-office/protocol';
import type { Connection } from '../data/live';
import { plural, useI18n } from '../i18n';
import { tightestQuota } from '../lib/quota';

interface Props {
  connection: Connection;
  total: number;
  needsYou: number;
  quotas: readonly Quota[];
  /** «ждут тебя» and the quota open the «Сводка» tab. */
  onOpenSummary: () => void;
}

/** Phone header: one 44 px line — title, «N агентов», «ждут тебя N», quota left. */
export function PhoneHeader({ connection, total, needsYou, quotas, onOpenSummary }: Props) {
  const tr = useI18n();
  const { t } = tr;
  const quota = tightestQuota(quotas);
  const quotaLevel = !quota
    ? ''
    : quota.leftPercent <= 15
      ? 'bad'
      : quota.leftPercent <= 40
        ? 'warn'
        : 'ok';
  return (
    <header className="phead">
      <h1 className="phead__title">{t('appTitle')}</h1>
      <span
        className={`phead__conn pill--${connection}`}
        role="status"
        aria-label={t(`conn.${connection}`)}
        title={t(`conn.${connection}`)}
      />
      <span className="phead__agents">{plural(tr, 'header.agents', total)}</span>
      <button
        type="button"
        className={`phead__btn phead__needs${needsYou > 0 ? ' phead__needs--alert' : ''}`}
        aria-label={t('header.needsYouLabel', { count: needsYou })}
        onClick={onOpenSummary}
      >
        {t('header.needsYou', { count: needsYou })}
      </button>
      {quota && (
        <button
          type="button"
          className={`phead__btn phead__quota phead__quota--${quotaLevel}`}
          aria-label={t('header.quotaLabel', {
            left: quota.leftPercent,
            provider: quota.provider,
            window: quota.window,
          })}
          title={t('header.quotaLabel', {
            left: quota.leftPercent,
            provider: quota.provider,
            window: quota.window,
          })}
          onClick={onOpenSummary}
        >
          <span className="phead__bar" aria-hidden="true">
            <span style={{ width: `${quota.leftPercent}%` }} />
          </span>
          {quota.leftPercent}%
        </button>
      )}
    </header>
  );
}
