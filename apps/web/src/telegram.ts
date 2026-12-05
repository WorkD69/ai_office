/**
 * Minimal typing of the Telegram Mini App SDK surface this app uses.
 * Docs: https://core.telegram.org/bots/webapps
 */
export interface TelegramBackButton {
  show(): void;
  hide(): void;
  onClick(cb: () => void): void;
  offClick(cb: () => void): void;
}

export interface TelegramHaptics {
  selectionChanged(): void;
  impactOccurred(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft'): void;
}

export interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: { user?: { language_code?: string } };
  version?: string;
  /** 'ios' | 'android' | 'tdesktop' | 'macos' | 'weba' | 'webk' | 'unknown' … */
  platform?: string;
  colorScheme?: 'light' | 'dark';
  isFullscreen?: boolean;
  ready(): void;
  expand(): void;
  /** Bot API 8.0+. Safe areas then come as --tg-(content-)safe-area-inset-* CSS variables. */
  requestFullscreen?(): void;
  isVersionAtLeast?(version: string): boolean;
  disableVerticalSwipes?(): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  /** Opens a t.me link in the Telegram client; the Mini App stays open (Bot API 7.0+). */
  openTelegramLink?(url: string): void;
  BackButton?: TelegramBackButton;
  HapticFeedback?: TelegramHaptics;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

/** The SDK object exists even in a normal browser; only a non-empty initData means "inside Telegram". */
export function getTelegram(): TelegramWebApp | null {
  const wa = typeof window === 'undefined' ? undefined : window.Telegram?.WebApp;
  return wa && wa.initData ? wa : null;
}

/** Phones only: on desktop and web clients full screen would take over the whole monitor. */
const FULLSCREEN_PLATFORMS: ReadonlySet<string> = new Set(['ios', 'android']);

export function canGoFullscreen(wa: TelegramWebApp): boolean {
  return (
    typeof wa.requestFullscreen === 'function' &&
    !wa.isFullscreen &&
    FULLSCREEN_PLATFORMS.has(wa.platform ?? '') &&
    wa.isVersionAtLeast?.('8.0') === true
  );
}

export function initTelegram(): void {
  const wa = getTelegram();
  if (!wa) return;
  wa.ready();
  wa.expand();
  // Failure is reported by the client as a `fullscreenFailed` event; the expanded view stays.
  if (canGoFullscreen(wa)) wa.requestFullscreen?.();
  if (wa.isVersionAtLeast?.('7.7')) wa.disableVerticalSwipes?.();
  if (wa.isVersionAtLeast?.('6.1')) {
    wa.setHeaderColor?.('#14121c');
    wa.setBackgroundColor?.('#14121c');
  }
}

export function haptic(): void {
  const wa = getTelegram();
  if (wa?.isVersionAtLeast?.('6.1')) wa.HapticFeedback?.selectionChanged();
}
