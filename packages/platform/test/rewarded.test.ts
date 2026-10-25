import { describe, expect, it } from 'vitest';
import { RewardedAdService } from '../src/rewarded';
import { fakeHost } from './fakes';

const units = { timeUp: 'adunit-time', propRefill: 'adunit-prop' };

describe('RewardedAdService', () => {
  it('reports unsupported when the placement has no ad unit or the host has no rewarded video', async () => {
    const host = fakeHost('wechat');
    expect(await new RewardedAdService(host.api, units, 'wechat').show('offlineDouble')).toEqual({ ok: false, reason: 'unsupported' });
    expect(await new RewardedAdService(null, units, 'web').show('timeUp')).toEqual({ ok: false, reason: 'unsupported' });
  });

  it('grants only when the ad was watched to the end', async () => {
    const host = fakeHost('wechat');
    const ads = new RewardedAdService(host.api, units, 'wechat');
    host.ad.closeWith = { isEnded: true };
    expect(await ads.show('timeUp')).toEqual({ ok: true });
    host.ad.closeWith = { isEnded: false };
    expect(await ads.show('timeUp')).toEqual({ ok: false, reason: 'not_finished' });
  });

  it('treats a close without a result as finished (old WeChat base libraries)', async () => {
    const host = fakeHost('wechat');
    host.ad.closeWith = undefined;
    expect(await new RewardedAdService(host.api, units, 'wechat').show('timeUp')).toEqual({ ok: true });
  });

  it('accepts Douyin\'s count but not on WeChat', async () => {
    const tt = fakeHost('douyin');
    tt.ad.closeWith = { isEnded: false, count: 1 };
    expect(await new RewardedAdService(tt.api, units, 'douyin').show('timeUp')).toEqual({ ok: true });
    const wx = fakeHost('wechat');
    wx.ad.closeWith = { isEnded: false, count: 1 };
    expect(await new RewardedAdService(wx.api, units, 'wechat').show('timeUp')).toEqual({ ok: false, reason: 'not_finished' });
  });

  it('loads and retries once when the ad was not ready', async () => {
    const host = fakeHost('wechat');
    const outcome = await new RewardedAdService(host.api, units, 'wechat').show('timeUp');
    expect(outcome).toEqual({ ok: true });
    expect(host.ad.loadCalls).toBe(1);
  });

  it('maps error 1004 to no_fill and other errors to error', async () => {
    const host = fakeHost('wechat');
    const ads = new RewardedAdService(host.api, units, 'wechat');
    host.ad.loadError = { errCode: 1004, errMsg: 'no advertisement' };
    expect(await ads.show('timeUp')).toEqual({ ok: false, reason: 'no_fill', code: 1004, message: 'no advertisement' });
    host.ad.loadError = { errCode: 1000, errMsg: 'backend error' };
    expect(await ads.show('timeUp')).toEqual({ ok: false, reason: 'error', code: 1000, message: 'backend error' });
  });

  it('refuses a second ad while one is showing', async () => {
    const host = fakeHost('wechat');
    const ads = new RewardedAdService(host.api, units, 'wechat');
    const first = ads.show('timeUp');
    expect(await ads.show('propRefill')).toEqual({ ok: false, reason: 'busy' });
    expect(await first).toEqual({ ok: true });
  });

  it('creates each ad unit once and attaches listeners once, so a reward never fires twice', async () => {
    const host = fakeHost('wechat');
    const ads = new RewardedAdService(host.api, { timeUp: 'same-unit' }, 'wechat');
    ads.preload('timeUp');
    await ads.show('timeUp');
    await ads.show('timeUp');
    expect(host.calls.createRewardedVideoAd).toHaveLength(1);
    expect(host.ad.listenerCount).toBe(1);
  });

  it('flags WeChat\'s fallback share page', async () => {
    const host = fakeHost('wechat');
    host.ad.fallbackSharePage = true;
    expect(await new RewardedAdService(host.api, units, 'wechat').show('timeUp')).toEqual({ ok: true, fallbackShare: true });
  });
});
