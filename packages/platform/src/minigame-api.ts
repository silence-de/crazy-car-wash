// The slice of the WeChat (`wx`) and Douyin (`tt`) mini-game APIs this package uses.
// Both hosts expose largely the same names; differences are noted. Everything optional is feature-detected.

export interface ApiError {
  errMsg?: string;
  errCode?: number;
  errNo?: number;
}

export interface Callbacks<S = void> {
  success?: (res: S) => void;
  fail?: (err: ApiError) => void;
  complete?: () => void;
}

export interface WindowInfoLike {
  pixelRatio?: number;
  screenWidth?: number;
  screenHeight?: number;
  windowWidth?: number;
  windowHeight?: number;
  statusBarHeight?: number;
  safeArea?: { left: number; right: number; top: number; bottom: number; width: number; height: number };
}

export interface RectLike {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

export interface RewardedVideoAdLike {
  load(): Promise<unknown>;
  show(): Promise<unknown>;
  onLoad?(cb: (res?: { useFallbackSharePage?: boolean }) => void): void;
  onError(cb: (err: ApiError) => void): void;
  /** WeChat: `{ isEnded }` (undefined on very old base libraries). Douyin: `{ isEnded, count }`. */
  onClose(cb: (res?: { isEnded?: boolean; count?: number }) => void): void;
}

export interface GameRecorderManagerLike {
  start(opts: { duration?: number }): void;
  stop(): void;
  onStart?(cb: () => void): void;
  onStop(cb: (res: { videoPath: string }) => void): void;
  onError?(cb: (err: ApiError) => void): void;
}

/** Fields of the launch / onShow options this package reads. */
export interface LaunchOptionsLike {
  scene?: string | number;
  query?: Record<string, string>;
  /** Douyin: e.g. `homepage`. */
  launch_from?: string;
  /** Douyin: e.g. `sidebar_card`. */
  location?: string;
}

export interface MiniGameApi {
  getStorageSync(key: string): unknown;
  setStorageSync(key: string, value: string): void;
  removeStorageSync(key: string): void;

  onShow(cb: (res: LaunchOptionsLike) => void): void;
  onHide(cb: () => void): void;
  getLaunchOptionsSync?(): LaunchOptionsLike;

  /** WeChat base library 2.20.1+; preferred over the deprecated getSystemInfoSync. */
  getWindowInfo?(): WindowInfoLike;
  getSystemInfoSync?(): WindowInfoLike;
  getMenuButtonBoundingClientRect?(): RectLike;

  /** WeChat takes `type`; Douyin ignores it. */
  vibrateShort?(opts: { type?: 'light' | 'medium' | 'heavy' } & Callbacks): void;

  /** Douyin takes `force`; with `force: false` it returns an anonymous code instead of prompting. */
  login(opts: { force?: boolean } & Callbacks<{ code?: string; anonymousCode?: string; isLogin?: boolean }>): void;

  createRewardedVideoAd?(opts: { adUnitId: string }): RewardedVideoAdLike;

  /** WeChat has no success callback for sharing; Douyin does and also takes `channel: 'video'`. */
  shareAppMessage?(opts: Record<string, unknown> & Callbacks): void;
  showShareMenu?(opts: Record<string, unknown>): void;
  onShareAppMessage?(cb: () => Record<string, unknown>): void;

  /** Douyin only. */
  getGameRecorderManager?(): GameRecorderManagerLike;
  /** Douyin only: `scene: 'sidebar'`. */
  checkScene?(opts: { scene: string } & Callbacks<{ isExist: boolean }>): void;
  navigateToScene?(opts: { scene: string } & Callbacks): void;

  request?(
    opts: { url: string; method?: string; data?: unknown; header?: Record<string, string>; timeout?: number } & Callbacks<{ statusCode: number; data: unknown }>,
  ): void;
}
