// Rewarded video, the game's only income. One rule above all: grant the reward only when the
// platform says the ad was watched to the end.
import type { MiniGameApi, RewardedVideoAdLike } from './minigame-api';
import type { AdOutcome, AdPlacement, AdUnits, PlatformKind } from './types';

/** Error code both hosts use when no ad is available. */
const NO_FILL = 1004;

export class RewardedAdService {
  private readonly ads = new Map<string, RewardedVideoAdLike>();
  private readonly fallbackShare = new Set<string>();
  private pending: ((outcome: AdOutcome) => void) | null = null;

  constructor(
    private readonly api: MiniGameApi | null,
    private readonly units: AdUnits,
    private readonly kind: PlatformKind,
  ) {}

  preload(placement: AdPlacement): void {
    this.get(placement)?.load().catch(() => {
      /* a failed preload is retried when the ad is shown */
    });
  }

  show(placement: AdPlacement): Promise<AdOutcome> {
    if (this.pending) return Promise.resolve({ ok: false, reason: 'busy' });
    const ad = this.get(placement);
    if (!ad) return Promise.resolve({ ok: false, reason: 'unsupported' });
    return new Promise<AdOutcome>((resolve) => {
      this.pending = resolve;
      // If the ad isn't loaded yet, show() rejects: load once and try again.
      ad.show()
        .catch(() => ad.load().then(() => ad.show()))
        .catch((err: unknown) => this.finish(failure(err)));
    });
  }

  private get(placement: AdPlacement): RewardedVideoAdLike | null {
    const unit = this.units[placement];
    if (!unit || !this.api?.createRewardedVideoAd) return null;
    let ad = this.ads.get(unit);
    if (!ad) {
      // Hosts return the same instance per ad unit, so listeners are attached exactly once here;
      // attaching them per show() would fire the reward several times.
      ad = this.api.createRewardedVideoAd({ adUnitId: unit });
      ad.onLoad?.((res) => {
        if (res?.useFallbackSharePage) this.fallbackShare.add(unit);
        else this.fallbackShare.delete(unit);
      });
      ad.onClose((res) => this.finish(this.closed(res, unit)));
      ad.onError((err) => this.finish(failure(err)));
      this.ads.set(unit, ad);
    }
    return ad;
  }

  private closed(res: { isEnded?: boolean; count?: number } | undefined, unit: string): AdOutcome {
    // Very old WeChat base libraries pass nothing: the close button only appeared after the end.
    const ended = res === undefined || res.isEnded === true || (this.kind === 'douyin' && (res.count ?? 0) > 0);
    if (!ended) return { ok: false, reason: 'not_finished' };
    return this.fallbackShare.has(unit) ? { ok: true, fallbackShare: true } : { ok: true };
  }

  private finish(outcome: AdOutcome): void {
    const resolve = this.pending;
    if (!resolve) return; // a preload error or a stray close: nobody is waiting
    this.pending = null;
    resolve(outcome);
  }
}

function failure(err: unknown): AdOutcome {
  const e = (err ?? {}) as { errCode?: number; errMsg?: string };
  if (e.errCode === NO_FILL) return { ok: false, reason: 'no_fill', code: NO_FILL, message: e.errMsg };
  return { ok: false, reason: 'error', code: e.errCode, message: e.errMsg };
}
