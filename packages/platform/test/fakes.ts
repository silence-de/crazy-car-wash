// Fake WeChat / Douyin hosts that follow the documented behaviour closely enough to test against.
import type { ApiError, Callbacks, GameRecorderManagerLike, LaunchOptionsLike, MiniGameApi, RewardedVideoAdLike } from '../src/minigame-api';

type CloseResult = { isEnded?: boolean; count?: number } | undefined;

export class FakeAd implements RewardedVideoAdLike {
  loaded = false;
  loadCalls = 0;
  /** What load() does: succeed, or fail with this error. */
  loadError: ApiError | null = null;
  /** Ask WeChat's fallback share page to replace the ad. */
  fallbackSharePage = false;
  /** What onClose reports after show(). */
  closeWith: CloseResult = { isEnded: true };
  private loadCb?: (res?: { useFallbackSharePage?: boolean }) => void;
  private errorCbs: ((err: ApiError) => void)[] = [];
  private closeCbs: ((res?: CloseResult) => void)[] = [];

  load(): Promise<unknown> {
    this.loadCalls++;
    if (this.loadError) {
      const err = this.loadError;
      for (const cb of this.errorCbs) cb(err);
      return Promise.reject(err);
    }
    this.loaded = true;
    this.loadCb?.({ useFallbackSharePage: this.fallbackSharePage });
    return Promise.resolve();
  }

  show(): Promise<unknown> {
    if (!this.loaded) return Promise.reject({ errMsg: 'video not ready' });
    this.loaded = false;
    // The player closes the ad a moment after it appears.
    setTimeout(() => {
      for (const cb of this.closeCbs) cb(this.closeWith);
    }, 0);
    return Promise.resolve();
  }

  onLoad(cb: (res?: { useFallbackSharePage?: boolean }) => void): void {
    this.loadCb = cb;
  }
  onError(cb: (err: ApiError) => void): void {
    this.errorCbs.push(cb);
  }
  onClose(cb: (res?: CloseResult) => void): void {
    this.closeCbs.push(cb);
  }
  get listenerCount(): number {
    return this.closeCbs.length;
  }
}

export class FakeRecorder implements GameRecorderManagerLike {
  startOpts: { duration?: number } | null = null;
  private stopCb?: (res: { videoPath: string }) => void;
  private startCb?: () => void;
  start(opts: { duration?: number }): void {
    this.startOpts = opts;
    this.startCb?.();
  }
  stop(): void {
    setTimeout(() => this.stopCb?.({ videoPath: 'ttfile://temp/clip.mp4' }), 0);
  }
  onStart(cb: () => void): void {
    this.startCb = cb;
  }
  onStop(cb: (res: { videoPath: string }) => void): void {
    this.stopCb = cb;
  }
}

export interface FakeHost {
  api: MiniGameApi;
  store: Map<string, string>;
  ad: FakeAd;
  recorder: FakeRecorder;
  calls: Record<string, unknown[]>;
  show(res: LaunchOptionsLike): void;
  hide(): void;
  /** Make the next login / request / share fail. */
  fail: { login?: boolean; request?: boolean; share?: boolean; sidebar?: boolean };
}

export function fakeHost(kind: 'wechat' | 'douyin', launch: LaunchOptionsLike = { scene: 1001, query: {} }): FakeHost {
  const store = new Map<string, string>();
  const ad = new FakeAd();
  const recorder = new FakeRecorder();
  const calls: Record<string, unknown[]> = {};
  const record = (name: string, arg: unknown): void => {
    (calls[name] ??= []).push(arg);
  };
  const fail: FakeHost['fail'] = {};
  let onShow: ((res: LaunchOptionsLike) => void) | undefined;
  let onHide: (() => void) | undefined;
  const respond = <S>(opts: Callbacks<S>, ok: boolean, res: S): void => {
    if (ok) opts.success?.(res);
    else opts.fail?.({ errMsg: 'fake failure' });
    opts.complete?.();
  };

  const api: MiniGameApi = {
    getStorageSync: (key) => store.get(key) ?? '', // WeChat returns '' for missing keys
    setStorageSync: (key, value) => void store.set(key, value),
    removeStorageSync: (key) => void store.delete(key),
    onShow: (cb) => void (onShow = cb),
    onHide: (cb) => void (onHide = cb),
    getLaunchOptionsSync: () => launch,
    getWindowInfo: () => ({ pixelRatio: 3, windowWidth: 390, windowHeight: 844, statusBarHeight: 47, safeArea: { left: 0, right: 390, top: 47, bottom: 810, width: 390, height: 763 } }),
    getMenuButtonBoundingClientRect: () => ({ left: 281, right: 368, top: 51, bottom: 83, width: 87, height: 32 }),
    vibrateShort: (opts) => record('vibrateShort', opts),
    login: (opts) => {
      record('login', opts);
      respond(opts, !fail.login, kind === 'douyin' ? { anonymousCode: 'anon-123', isLogin: false } : { code: 'wx-code-1' });
    },
    createRewardedVideoAd: (opts) => {
      record('createRewardedVideoAd', opts);
      return ad;
    },
    shareAppMessage: (opts) => {
      record('shareAppMessage', opts);
      // WeChat never calls back from shareAppMessage.
      if (kind === 'douyin') respond(opts, !fail.share, undefined);
    },
    showShareMenu: (opts) => record('showShareMenu', opts),
    onShareAppMessage: (cb) => record('onShareAppMessage', cb()),
    request: (opts) => {
      record('request', opts);
      respond(opts, !fail.request, { statusCode: 200, data: { echo: opts.data ?? null } });
    },
  };
  if (kind === 'douyin') {
    api.getGameRecorderManager = () => recorder;
    api.checkScene = (opts) => respond(opts, true, { isExist: !fail.sidebar });
    api.navigateToScene = (opts) => {
      record('navigateToScene', opts);
      respond(opts, !fail.sidebar, undefined);
    };
  }
  return {
    api,
    store,
    ad,
    recorder,
    calls,
    fail,
    show: (res) => onShow?.(res),
    hide: () => onHide?.(),
  };
}
