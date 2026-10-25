// Browser implementation: the web prototype, the Cocos web build and automated tests run on it.
// Rewarded ads are simulated (they succeed after a short delay).
import type { AdOutcome, KeyValueStorage, LaunchInfo, Platform, ScreenInfo } from './types';

export interface WebOptions {
  /** How long the simulated ad "plays". */
  simulateAdMs?: number;
  /** What the simulated ad returns, for testing the no-reward paths. */
  simulateAdOutcome?: AdOutcome;
}

/** localStorage, falling back to memory when it is blocked (private mode, sandboxed frames, Node). */
function webStorage(): KeyValueStorage {
  const memory = new Map<string, string>();
  const ls = ((): Storage | null => {
    try {
      return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
      return null;
    }
  })();
  return {
    get(key) {
      try {
        if (ls) return ls.getItem(key);
      } catch {
        /* fall through to memory */
      }
      return memory.get(key) ?? null;
    },
    set(key, value) {
      try {
        if (ls) return ls.setItem(key, value);
      } catch {
        /* fall through to memory */
      }
      memory.set(key, value);
    },
    remove(key) {
      try {
        ls?.removeItem(key);
      } catch {
        /* ignore */
      }
      memory.delete(key);
    },
  };
}

function launchFromLocation(): LaunchInfo {
  const query: Record<string, string> = {};
  if (typeof location !== 'undefined') new URLSearchParams(location.search).forEach((v, k) => (query[k] = v));
  return { scene: 'web', query, fromSidebar: false };
}

export function createWebPlatform(options: WebOptions = {}): Platform {
  const hasWindow = typeof window !== 'undefined';
  const launch = launchFromLocation();
  let adBusy = false;

  const onVisibility = (want: 'visible' | 'hidden', fn: () => void): (() => void) => {
    if (typeof document === 'undefined') return () => {};
    const handler = (): void => {
      if (document.visibilityState === want) fn();
    };
    document.addEventListener('visibilitychange', handler);
    return () => document.removeEventListener('visibilitychange', handler);
  };

  const screen = (): ScreenInfo => {
    const width = hasWindow ? window.innerWidth : 375;
    const height = hasWindow ? window.innerHeight : 667;
    return {
      width,
      height,
      pixelRatio: hasWindow ? window.devicePixelRatio || 1 : 1,
      safeArea: { left: 0, top: 0, right: width, bottom: height, width, height },
      menuButton: null,
    };
  };

  return {
    kind: 'web',
    storage: webStorage(),
    screen,
    launchInfo: () => launch,
    onShow: (cb) => onVisibility('visible', () => cb(launch)),
    onHide: (cb) => onVisibility('hidden', cb),
    vibrate(strength = 'light') {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(strength === 'heavy' ? 30 : strength === 'medium' ? 20 : 12);
    },
    login: () => Promise.resolve({ anonymousCode: 'web' }),
    preloadRewardedAd: () => {},
    showRewardedAd: () => {
      if (adBusy) return Promise.resolve({ ok: false, reason: 'busy' } as AdOutcome);
      adBusy = true;
      return new Promise<AdOutcome>((resolve) =>
        setTimeout(() => {
          adBusy = false;
          resolve(options.simulateAdOutcome ?? { ok: true });
        }, options.simulateAdMs ?? 1500),
      );
    },
    share: () => Promise.resolve(false),
    setMenuShare: () => {},
    recorder: null,
    shareVideo: () => Promise.resolve(false),
    sidebar: null,
    async request(req) {
      const res = await fetch(req.url, {
        method: req.method ?? 'GET',
        headers: { 'content-type': 'application/json', ...(req.headers ?? {}) },
        body: req.data === undefined || req.method === undefined || req.method === 'GET' ? undefined : JSON.stringify(req.data),
      });
      const text = await res.text();
      let data: unknown = text;
      try {
        data = JSON.parse(text);
      } catch {
        /* not JSON: keep the text */
      }
      return { status: res.status, data: data as never };
    },
  };
}
