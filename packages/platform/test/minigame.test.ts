import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMiniGamePlatform, createPlatform, createWebPlatform, detectPlatform } from '../src';
import { fakeHost } from './fakes';

describe('mini-game platform (shared WeChat / Douyin implementation)', () => {
  it('treats WeChat\'s empty string as a missing key', () => {
    const host = fakeHost('wechat');
    const p = createMiniGamePlatform(host.api, 'wechat');
    expect(p.storage.get('save')).toBeNull();
    p.storage.set('save', '{"coins":3}');
    expect(p.storage.get('save')).toBe('{"coins":3}');
    p.storage.remove('save');
    expect(host.store.has('save')).toBe(false);
  });

  it('reports the safe area and the capsule button', () => {
    const p = createMiniGamePlatform(fakeHost('wechat').api, 'wechat');
    expect(p.screen()).toEqual({
      width: 390,
      height: 844,
      pixelRatio: 3,
      safeArea: { left: 0, right: 390, top: 47, bottom: 810, width: 390, height: 763 },
      menuButton: { left: 281, right: 368, top: 51, bottom: 83, width: 87, height: 32 },
    });
  });

  it('falls back to getSystemInfoSync and survives a throwing capsule query', () => {
    const host = fakeHost('douyin');
    delete host.api.getWindowInfo;
    host.api.getSystemInfoSync = () => ({ pixelRatio: 2, screenWidth: 360, screenHeight: 780, statusBarHeight: 24 });
    host.api.getMenuButtonBoundingClientRect = () => {
      throw new Error('not supported');
    };
    const s = createMiniGamePlatform(host.api, 'douyin').screen();
    expect(s.safeArea).toEqual({ left: 0, top: 24, right: 360, bottom: 780, width: 360, height: 756 });
    expect(s.menuButton).toBeNull();
  });

  it('detects a Douyin sidebar entry on launch and on show', () => {
    const host = fakeHost('douyin', { scene: '021036', launch_from: 'homepage', location: 'sidebar_card' });
    const p = createMiniGamePlatform(host.api, 'douyin');
    expect(p.launchInfo().fromSidebar).toBe(true);
    const seen: boolean[] = [];
    const off = p.onShow((info) => seen.push(info.fromSidebar));
    host.show({ scene: '011001', launch_from: 'feed' });
    off();
    host.show({ launch_from: 'homepage', location: 'sidebar_card' });
    expect(seen).toEqual([false]);
    expect(p.launchInfo().fromSidebar).toBe(true);
    const wx = createMiniGamePlatform(fakeHost('wechat', { scene: 1089, launch_from: 'homepage', location: 'sidebar_card' }).api, 'wechat');
    expect(wx.launchInfo()).toEqual({ scene: '1089', query: {}, fromSidebar: false });
  });

  it('keeps the scene when the game comes back without one', () => {
    const host = fakeHost('wechat', { scene: 1001, query: {} });
    const p = createMiniGamePlatform(host.api, 'wechat');
    const seen: string[] = [];
    p.onShow((info) => seen.push(info.scene));
    host.show({ scene: Number.NaN, query: {} });
    host.show({ scene: 1089, query: {} });
    expect(seen).toEqual(['1001', '1089']);
    expect(p.launchInfo().scene).toBe('1089');
  });

  it('notifies on hide until unsubscribed', () => {
    const host = fakeHost('wechat');
    const p = createMiniGamePlatform(host.api, 'wechat');
    const fn = vi.fn();
    const off = p.onHide(fn);
    host.hide();
    off();
    host.hide();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('logs in without forcing a Douyin login prompt', async () => {
    const tt = fakeHost('douyin');
    expect(await createMiniGamePlatform(tt.api, 'douyin').login()).toEqual({ anonymousCode: 'anon-123' });
    expect(tt.calls.login?.[0]).toMatchObject({ force: false });
    const wx = fakeHost('wechat');
    expect(await createMiniGamePlatform(wx.api, 'wechat').login()).toEqual({ code: 'wx-code-1' });
    expect(wx.calls.login?.[0]).not.toHaveProperty('force');
    wx.fail.login = true;
    await expect(createMiniGamePlatform(wx.api, 'wechat').login()).rejects.toThrow('fake failure');
  });

  it('vibrates with a strength on WeChat only', () => {
    const wx = fakeHost('wechat');
    createMiniGamePlatform(wx.api, 'wechat').vibrate('medium');
    expect(wx.calls.vibrateShort?.[0]).toMatchObject({ type: 'medium' });
    const tt = fakeHost('douyin');
    createMiniGamePlatform(tt.api, 'douyin').vibrate('medium');
    expect(tt.calls.vibrateShort?.[0]).not.toHaveProperty('type');
  });

  it('shares: WeChat cannot confirm, Douyin reports the result', async () => {
    const wx = fakeHost('wechat');
    expect(await createMiniGamePlatform(wx.api, 'wechat').share({ title: '来洗车', query: 'from=share' })).toBe(true);
    expect(wx.calls.shareAppMessage?.[0]).toEqual({ title: '来洗车', imageUrl: undefined, query: 'from=share' });
    const tt = fakeHost('douyin');
    const p = createMiniGamePlatform(tt.api, 'douyin');
    expect(await p.share({ title: '来洗车' })).toBe(true);
    tt.fail.share = true;
    expect(await p.share({ title: '来洗车' })).toBe(false);
  });

  it('sets the menu share for both hosts', () => {
    const wx = fakeHost('wechat');
    createMiniGamePlatform(wx.api, 'wechat').setMenuShare(() => ({ title: '疯狂洗车行' }));
    expect(wx.calls.showShareMenu?.[0]).toEqual({ menus: ['shareAppMessage', 'shareTimeline'] });
    expect(wx.calls.onShareAppMessage?.[0]).toMatchObject({ title: '疯狂洗车行' });
  });

  it('records and shares a clip on Douyin', async () => {
    const tt = fakeHost('douyin');
    const p = createMiniGamePlatform(tt.api, 'douyin');
    expect(p.recorder).not.toBeNull();
    expect(await p.recorder?.stop()).toBeNull(); // nothing recording yet
    p.recorder?.start(600);
    expect(tt.recorder.startOpts).toEqual({ duration: 300 });
    expect(p.recorder?.recording).toBe(true);
    const path = await p.recorder?.stop();
    expect(path).toBe('ttfile://temp/clip.mp4');
    expect(await p.shareVideo({ title: '看我洗车', videoPath: path ?? '', topics: ['疯狂洗车行'] })).toBe(true);
    expect(tt.calls.shareAppMessage?.[0]).toMatchObject({ channel: 'video', extra: { videoPath: 'ttfile://temp/clip.mp4', videoTopics: ['疯狂洗车行'] } });
  });

  it('has no recorder or sidebar on WeChat', async () => {
    const p = createMiniGamePlatform(fakeHost('wechat').api, 'wechat');
    expect(p.recorder).toBeNull();
    expect(p.sidebar).toBeNull();
    expect(await p.shareVideo({ title: 'x', videoPath: 'y' })).toBe(false);
  });

  it('checks and opens the Douyin sidebar', async () => {
    const tt = fakeHost('douyin');
    const p = createMiniGamePlatform(tt.api, 'douyin');
    expect(await p.sidebar?.available()).toBe(true);
    expect(await p.sidebar?.open()).toBe(true);
    expect(tt.calls.navigateToScene?.[0]).toMatchObject({ scene: 'sidebar' });
    tt.fail.sidebar = true;
    expect(await p.sidebar?.available()).toBe(false);
  });

  it('makes HTTP requests through the host', async () => {
    const host = fakeHost('wechat');
    const p = createMiniGamePlatform(host.api, 'wechat');
    expect(await p.request({ url: 'https://api.example.com/save', method: 'PUT', data: { v: 1 }, timeoutMs: 5000 })).toEqual({ status: 200, data: { echo: { v: 1 } } });
    expect(host.calls.request?.[0]).toMatchObject({ method: 'PUT', timeout: 5000 });
    host.fail.request = true;
    await expect(p.request({ url: 'https://api.example.com/save' })).rejects.toThrow('fake failure');
  });
});

describe('detection', () => {
  it('prefers Douyin, then WeChat, then the web', () => {
    expect(detectPlatform({ tt: fakeHost('douyin').api, wx: fakeHost('wechat').api })).toBe('douyin');
    expect(detectPlatform({ wx: fakeHost('wechat').api })).toBe('wechat');
    expect(detectPlatform({})).toBe('web');
    expect(createPlatform({}, { wx: fakeHost('wechat').api }).kind).toBe('wechat');
    expect(createPlatform({}, {}).kind).toBe('web');
  });
});

describe('web platform', () => {
  afterEach(() => vi.useRealTimers());

  it('keeps working without localStorage', () => {
    const p = createWebPlatform();
    p.storage.set('k', 'v');
    expect(p.storage.get('k')).toBe('v');
    p.storage.remove('k');
    expect(p.storage.get('k')).toBeNull();
  });

  it('simulates rewarded ads and refuses overlapping ones', async () => {
    vi.useFakeTimers();
    const p = createWebPlatform({ simulateAdMs: 1000 });
    const first = p.showRewardedAd('timeUp');
    expect(await p.showRewardedAd('timeUp')).toEqual({ ok: false, reason: 'busy' });
    vi.advanceTimersByTime(1000);
    expect(await first).toEqual({ ok: true });
    const failing = createWebPlatform({ simulateAdMs: 0, simulateAdOutcome: { ok: false, reason: 'not_finished' } }).showRewardedAd('timeUp');
    vi.advanceTimersByTime(0);
    expect(await failing).toEqual({ ok: false, reason: 'not_finished' });
  });
});
