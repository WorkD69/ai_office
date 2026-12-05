import type { Quota } from '@ai-office/protocol';

export interface QuotaLeft {
  provider: string;
  window: string;
  /** Whole percent left, 0..100. */
  leftPercent: number;
}

/** Whole percent left of a window used `usedPercent`; the UI shows what is left, not usage. */
export function quotaLeft(usedPercent: number): number {
  return Math.round(100 - Math.min(100, Math.max(0, usedPercent)));
}

export type QuotaLevel = 'ok' | 'warn' | 'bad';

/** Colour of a quota by what is left (header and «Сводка» alike). */
export function quotaLevel(leftPercent: number): QuotaLevel {
  return leftPercent <= 15 ? 'bad' : leftPercent <= 40 ? 'warn' : 'ok';
}

/** The window closest to running out across all providers: what the phone header shows. */
export function tightestQuota(quotas: readonly Quota[]): QuotaLeft | null {
  let best: QuotaLeft | null = null;
  let bestUsed = -1;
  for (const q of quotas) {
    for (const w of q.windows) {
      if (w.usedPercent > bestUsed) {
        bestUsed = w.usedPercent;
        best = {
          provider: q.provider,
          window: w.name,
          leftPercent: quotaLeft(w.usedPercent),
        };
      }
    }
  }
  return best;
}
