// @ccw/platform: the platform services layer for 疯狂洗车行 (WeChat, Douyin, web).
import type { MiniGameApi } from './minigame-api';
import { createMiniGamePlatform } from './minigame';
import type { AdUnits, Platform, PlatformKind } from './types';
import { createWebPlatform, type WebOptions } from './web';

export * from './types';
export type { MiniGameApi } from './minigame-api';
export { createMiniGamePlatform } from './minigame';
export { RewardedAdService } from './rewarded';
export { createWebPlatform, type WebOptions } from './web';

interface Hosts {
  wx?: MiniGameApi;
  tt?: MiniGameApi;
}

const isApi = (v: unknown): v is MiniGameApi => !!v && typeof (v as MiniGameApi).getStorageSync === 'function';

/** Douyin is checked first, in case a host also provides a `wx` shim. */
export function detectPlatform(g: Hosts = globalThis as Hosts): PlatformKind {
  if (isApi(g.tt)) return 'douyin';
  if (isApi(g.wx)) return 'wechat';
  return 'web';
}

export interface CreatePlatformOptions {
  /** Ad unit ids from each platform's ad console. */
  adUnits?: { wechat?: AdUnits; douyin?: AdUnits };
  web?: WebOptions;
}

export function createPlatform(options: CreatePlatformOptions = {}, g: Hosts = globalThis as Hosts): Platform {
  const kind = detectPlatform(g);
  if (kind === 'douyin' && g.tt) return createMiniGamePlatform(g.tt, 'douyin', { adUnits: options.adUnits?.douyin });
  if (kind === 'wechat' && g.wx) return createMiniGamePlatform(g.wx, 'wechat', { adUnits: options.adUnits?.wechat });
  return createWebPlatform(options.web);
}
