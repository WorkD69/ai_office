import type { Quota } from '@ai-office/protocol';

export interface QuotaLeft {
  provider: string;
  window: string;
  /** Whole percent left, 0..100. */
  leftPercent: number;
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
          leftPercent: Math.round(100 - Math.min(100, Math.max(0, w.usedPercent))),
        };
      }
    }
  }
  return best;
}
