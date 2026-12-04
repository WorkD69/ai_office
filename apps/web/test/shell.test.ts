import { describe, expect, it } from 'vitest';
import type { Quota } from '@ai-office/protocol';
import { createTranslator, plural } from '../src/i18n';
import { quotaLeft, quotaLevel, tightestQuota } from '../src/lib/quota';
import { canGoFullscreen, type TelegramWebApp } from '../src/telegram';

const AT = '2026-12-01T10:00:00.000Z';
const quota = (provider: string, ...windows: Array<[string, number]>): Quota => ({
  provider,
  observedAt: AT,
  windows: windows.map(([name, usedPercent]) => ({ name, usedPercent, resetsAt: null })),
});

describe('tightestQuota (header)', () => {
  it('picks the window with the least left across all providers', () => {
    const q = tightestQuota([
      quota('Codex', ['5h', 40], ['week', 55]),
      quota('Claude', ['5h', 81.6], ['week', 30]),
    ]);
    expect(q).toEqual({ provider: 'Claude', window: '5h', leftPercent: 18 });
  });

  it('clamps and rounds, and is null without any window', () => {
    expect(tightestQuota([quota('Codex', ['5h', 100])])?.leftPercent).toBe(0);
    expect(tightestQuota([quota('Codex', ['5h', 0.4])])?.leftPercent).toBe(100);
    expect(tightestQuota([])).toBeNull();
    expect(tightestQuota([quota('Codex')])).toBeNull();
  });
});

describe('quota left', () => {
  it('turns usage into whole percent left, clamped', () => {
    expect(quotaLeft(52)).toBe(48);
    expect(quotaLeft(81.6)).toBe(18);
    expect(quotaLeft(120)).toBe(0);
    expect(quotaLeft(-3)).toBe(100);
  });

  it('colours by what is left: little left is warn, almost nothing is bad', () => {
    expect(quotaLevel(100)).toBe('ok');
    expect(quotaLevel(41)).toBe('ok');
    expect(quotaLevel(40)).toBe('warn');
    expect(quotaLevel(16)).toBe('warn');
    expect(quotaLevel(15)).toBe('bad');
    expect(quotaLevel(0)).toBe('bad');
  });
});

describe('plural', () => {
  const ru = createTranslator('ru');
  const en = createTranslator('en');
  it('uses Russian one / few / many forms', () => {
    expect(plural(ru, 'header.agents', 1)).toBe('1 агент');
    expect(plural(ru, 'header.agents', 3)).toBe('3 агента');
    expect(plural(ru, 'header.agents', 9)).toBe('9 агентов');
    expect(plural(ru, 'header.agents', 11)).toBe('11 агентов');
    expect(plural(ru, 'header.agents', 21)).toBe('21 агент');
    expect(plural(ru, 'header.agents', 0)).toBe('0 агентов');
  });
  it('uses English one / other forms', () => {
    expect(plural(en, 'header.agents', 1)).toBe('1 agent');
    expect(plural(en, 'header.agents', 2)).toBe('2 agents');
    expect(plural(en, 'header.agents', 0)).toBe('0 agents');
  });
});

describe('canGoFullscreen', () => {
  const wa = (version: string, platform: string): TelegramWebApp =>
    ({
      initData: 'x',
      version,
      platform,
      ready() {},
      expand() {},
      isVersionAtLeast: (v: string) => Number(version) >= Number(v),
      requestFullscreen() {},
    }) as TelegramWebApp;

  it('only on phones with Bot API 8.0+', () => {
    expect(canGoFullscreen(wa('8.0', 'ios'))).toBe(true);
    expect(canGoFullscreen(wa('9.1', 'android'))).toBe(true);
    expect(canGoFullscreen(wa('7.10', 'android'))).toBe(false);
    // Desktop and web clients: full screen would take over the whole monitor.
    expect(canGoFullscreen(wa('8.0', 'tdesktop'))).toBe(false);
    expect(canGoFullscreen(wa('8.0', 'weba'))).toBe(false);
  });

  it('not when the SDK lacks the method or is already full screen', () => {
    const old = { ...wa('8.0', 'ios'), requestFullscreen: undefined };
    expect(canGoFullscreen(old)).toBe(false);
    expect(canGoFullscreen({ ...wa('8.0', 'ios'), isFullscreen: true })).toBe(false);
  });
});
