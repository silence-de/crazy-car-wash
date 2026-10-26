// WeChat and Douyin share most API names, so one implementation serves both, with the
// differences switched on `kind`. See docs/tech-architecture-v1.md §4 for the verified differences.
import type { ApiError, GameRecorderManagerLike, LaunchOptionsLike, MiniGameApi, RectLike, WindowInfoLike } from './minigame-api';
import { RewardedAdService } from './rewarded';
import type {
  AdUnits,
  HttpRequest,
  HttpResponse,
  KeyValueStorage,
  LaunchInfo,
  LoginResult,
  Platform,
  Rect,
  ScreenInfo,
  ShareContent,
  SidebarEntry,
  VideoRecorder,
  VideoShareContent,
} from './types';

export interface MiniGameOptions {
  adUnits?: AdUnits;
}

const noop = (): void => {};
const errMessage = (err: ApiError | undefined, fallback: string): string => err?.errMsg ?? fallback;

const toRect = (r: RectLike): Rect => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height });

export function createMiniGamePlatform(api: MiniGameApi, kind: 'wechat' | 'douyin', options: MiniGameOptions = {}): Platform {
  const ads = new RewardedAdService(api, options.adUnits ?? {}, kind);

  // The WeChat developer tool reports NaN when the game comes back from its share sheet: '' means unknown.
  const sceneOf = (v: string | number | undefined): string => (v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v)) ? '' : String(v));

  const toLaunch = (o: LaunchOptionsLike | undefined): LaunchInfo => ({
    scene: sceneOf(o?.scene),
    query: { ...(o?.query ?? {}) },
    // Douyin's documented check for "opened from the sidebar card".
    fromSidebar: kind === 'douyin' && o?.launch_from === 'homepage' && o?.location === 'sidebar_card',
  });

  let launch = toLaunch(api.getLaunchOptionsSync?.());
  const showListeners = new Set<(info: LaunchInfo) => void>();
  const hideListeners = new Set<() => void>();
  // One host listener each; our own sets handle subscribe / unsubscribe.
  api.onShow((res) => {
    const next = toLaunch(res);
    // a show without a usable scene (back from the share sheet) keeps the scene we had
    launch = next.scene ? next : { ...next, scene: launch.scene };
    for (const fn of [...showListeners]) fn(launch);
  });
  api.onHide(() => {
    for (const fn of [...hideListeners]) fn();
  });

  const storage: KeyValueStorage = {
    get(key) {
      // WeChat returns '' for a missing key.
      const v = api.getStorageSync(key);
      return typeof v === 'string' && v !== '' ? v : null;
    },
    set(key, value) {
      api.setStorageSync(key, value);
    },
    remove(key) {
      api.removeStorageSync(key);
    },
  };

  const screen = (): ScreenInfo => {
    const info: WindowInfoLike = api.getWindowInfo?.() ?? api.getSystemInfoSync?.() ?? {};
    const width = info.windowWidth ?? info.screenWidth ?? 375;
    const height = info.windowHeight ?? info.screenHeight ?? 667;
    const top = info.statusBarHeight ?? 0;
    const safeArea = info.safeArea ? toRect(info.safeArea) : { left: 0, top, right: width, bottom: height, width, height: height - top };
    let menuButton: Rect | null = null;
    try {
      const r = api.getMenuButtonBoundingClientRect?.();
      if (r && r.width > 0) menuButton = toRect(r);
    } catch {
      menuButton = null;
    }
    return { width, height, pixelRatio: info.pixelRatio ?? 2, safeArea, menuButton };
  };

  const login = (): Promise<LoginResult> =>
    new Promise((resolve, reject) => {
      api.login({
        ...(kind === 'douyin' ? { force: false } : {}),
        success: (res) => resolve({ code: res.code || undefined, anonymousCode: res.anonymousCode || undefined }),
        fail: (err) => reject(new Error(errMessage(err, 'login failed'))),
      });
    });

  const toShare = (c: ShareContent): Record<string, unknown> => ({ title: c.title, imageUrl: c.imageUrl, query: c.query ?? '' });

  const share = (content: ShareContent): Promise<boolean> =>
    new Promise((resolve) => {
      if (!api.shareAppMessage) return resolve(false);
      if (kind === 'wechat') {
        // WeChat removed share callbacks: opening the panel is all we can know.
        api.shareAppMessage(toShare(content));
        return resolve(true);
      }
      api.shareAppMessage({ ...toShare(content), success: () => resolve(true), fail: () => resolve(false) });
    });

  const setMenuShare = (get: () => ShareContent): void => {
    api.showShareMenu?.(kind === 'wechat' ? { menus: ['shareAppMessage', 'shareTimeline'] } : {});
    api.onShareAppMessage?.(() => toShare(get()));
  };

  const recorder = kind === 'douyin' && api.getGameRecorderManager ? createRecorder(api.getGameRecorderManager()) : null;

  const shareVideo = (content: VideoShareContent): Promise<boolean> =>
    new Promise((resolve) => {
      if (kind !== 'douyin' || !api.shareAppMessage) return resolve(false);
      api.shareAppMessage({
        channel: 'video',
        title: content.title,
        query: content.query ?? '',
        extra: { videoPath: content.videoPath, videoTopics: content.topics ?? [] },
        success: () => resolve(true),
        fail: () => resolve(false),
      });
    });

  const sidebar: SidebarEntry | null =
    kind === 'douyin' && api.checkScene && api.navigateToScene
      ? {
          available: () =>
            new Promise((resolve) => {
              api.checkScene?.({ scene: 'sidebar', success: (res) => resolve(!!res.isExist), fail: () => resolve(false) });
            }),
          open: () =>
            new Promise((resolve) => {
              api.navigateToScene?.({ scene: 'sidebar', success: () => resolve(true), fail: () => resolve(false) });
            }),
        }
      : null;

  const request = <T>(req: HttpRequest): Promise<HttpResponse<T>> =>
    new Promise((resolve, reject) => {
      if (!api.request) return reject(new Error('request is not available'));
      api.request({
        url: req.url,
        method: req.method ?? 'GET',
        data: req.data,
        header: req.headers,
        timeout: req.timeoutMs,
        success: (res) => resolve({ status: res.statusCode, data: res.data as T }),
        fail: (err) => reject(new Error(errMessage(err, 'request failed'))),
      });
    });

  return {
    kind,
    storage,
    screen,
    launchInfo: () => launch,
    onShow(cb) {
      showListeners.add(cb);
      return () => showListeners.delete(cb);
    },
    onHide(cb) {
      hideListeners.add(cb);
      return () => hideListeners.delete(cb);
    },
    vibrate(strength = 'light') {
      api.vibrateShort?.(kind === 'wechat' ? { type: strength, fail: noop } : { fail: noop });
    },
    login,
    preloadRewardedAd: (placement) => ads.preload(placement),
    showRewardedAd: (placement) => ads.show(placement),
    share,
    setMenuShare,
    recorder,
    shareVideo,
    sidebar,
    request,
  };
}

function createRecorder(rec: GameRecorderManagerLike): VideoRecorder {
  let recording = false;
  let waiting: ((path: string | null) => void) | null = null;
  rec.onStart?.(() => {
    recording = true;
  });
  rec.onStop((res) => {
    recording = false;
    const resolve = waiting;
    waiting = null;
    resolve?.(res?.videoPath || null);
  });
  rec.onError?.(() => {
    recording = false;
    const resolve = waiting;
    waiting = null;
    resolve?.(null);
  });
  return {
    get recording() {
      return recording;
    },
    start(maxSeconds = 300) {
      recording = true;
      rec.start({ duration: Math.min(300, Math.max(3, Math.round(maxSeconds))) });
    },
    stop() {
      if (!recording) return Promise.resolve(null);
      return new Promise((resolve) => {
        waiting = resolve;
        rec.stop();
      });
    },
  };
}
