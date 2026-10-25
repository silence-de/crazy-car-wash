// The one interface game code talks to. WeChat, Douyin and the web each implement it,
// so nothing outside this package ever calls `wx.*` or `tt.*` directly.

export type PlatformKind = 'wechat' | 'douyin' | 'web';

/** A rectangle in logical (CSS) pixels. */
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface ScreenInfo {
  /** Window size in logical pixels. */
  width: number;
  height: number;
  pixelRatio: number;
  /** Area clear of notches and the home indicator. */
  safeArea: Rect;
  /** The capsule (menu) button at the top right; keep UI clear of it. Null where there is none. */
  menuButton: Rect | null;
}

/** String key/value storage. Same shape as @ccw/core's KeyValueStorage. */
export interface KeyValueStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export interface LaunchInfo {
  /** Entry scene as reported by the host app (WeChat uses numbers, Douyin strings). */
  scene: string;
  query: Record<string, string>;
  /** Douyin: entered from the sidebar card, which is what the sidebar reward requires. */
  fromSidebar: boolean;
}

/** One-time login codes for the server to exchange (code2Session). */
export interface LoginResult {
  code?: string;
  /** Douyin gives this when the user isn't logged in to Douyin. */
  anonymousCode?: string;
}

export type AdPlacement = 'timeUp' | 'propRefill' | 'doubleReward' | 'offlineDouble';

/** Ad unit id per placement, from each platform's ad console. */
export type AdUnits = Partial<Record<AdPlacement, string>>;

export type AdFailReason =
  /** Closed before the end: no reward. */
  | 'not_finished'
  /** No ad available right now (error 1004). */
  | 'no_fill'
  | 'error'
  /** No ad unit configured, or the host has no rewarded video. */
  | 'unsupported'
  /** Another ad is already showing. */
  | 'busy';

export type AdOutcome =
  /** Watched to the end: grant the reward. `fallbackShare` means WeChat showed its share page instead of an ad. */
  | { ok: true; fallbackShare?: boolean }
  | { ok: false; reason: AdFailReason; code?: number; message?: string };

export interface ShareContent {
  title: string;
  imageUrl?: string;
  /** Query string handed to whoever opens the share, e.g. `from=share`. */
  query?: string;
}

export interface VideoShareContent extends ShareContent {
  videoPath: string;
  topics?: string[];
}

export interface VideoRecorder {
  readonly recording: boolean;
  /** Douyin caps one recording at 300 seconds. */
  start(maxSeconds?: number): void;
  /** Stops and resolves with the video file path, or null when nothing was recorded. */
  stop(): Promise<string | null>;
}

export interface SidebarEntry {
  /** Whether this host app has the sidebar; only then show the "go to sidebar" button. */
  available(): Promise<boolean>;
  open(): Promise<boolean>;
}

export interface HttpRequest {
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  data?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export interface HttpResponse<T = unknown> {
  status: number;
  data: T;
}

export interface Platform {
  readonly kind: PlatformKind;
  readonly storage: KeyValueStorage;
  screen(): ScreenInfo;
  /** How the game was opened most recently (cold start or back from the background). */
  launchInfo(): LaunchInfo;
  /** Called when the game comes back to the foreground. Returns an unsubscribe function. */
  onShow(cb: (info: LaunchInfo) => void): () => void;
  /** Called when the game goes to the background: pause and save here. */
  onHide(cb: () => void): () => void;
  vibrate(strength?: 'light' | 'medium' | 'heavy'): void;
  login(): Promise<LoginResult>;
  /** Start loading the ad early so it shows instantly when tapped. */
  preloadRewardedAd(placement: AdPlacement): void;
  showRewardedAd(placement: AdPlacement): Promise<AdOutcome>;
  /** Opens the share panel. WeChat no longer reports whether the user actually shared. */
  share(content: ShareContent): Promise<boolean>;
  /** What the share item in the top-right menu sends. */
  setMenuShare(get: () => ShareContent): void;
  /** Gameplay recording (Douyin); null elsewhere. */
  readonly recorder: VideoRecorder | null;
  /** Publish a recorded clip (Douyin). Must be called directly from a tap handler. */
  shareVideo(content: VideoShareContent): Promise<boolean>;
  /** Douyin's sidebar entry; null elsewhere. */
  readonly sidebar: SidebarEntry | null;
  request<T = unknown>(req: HttpRequest): Promise<HttpResponse<T>>;
}
