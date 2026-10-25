import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { createMiniGamePlatform } from '@ccw/platform';
import { fakeHost } from '../../platform/test/fakes';
import { startProbe } from '../src/probe';

/** Records what the probe draws; implements only the 2D calls it uses. */
function fakeCtx() {
  const texts: string[] = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    fillRect() {},
    strokeRect() {},
    scale() {},
    fillText(t: string) {
      texts.push(t);
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts };
}

const settle = () => new Promise((r) => setTimeout(r, 5));

describe('platform probe', () => {
  it('runs every capability on a Douyin host and logs the results', async () => {
    const host = fakeHost('douyin');
    const platform = createMiniGamePlatform(host.api, 'douyin');
    const { ctx } = fakeCtx();
    let tapHandler: ((x: number, y: number) => void) | undefined;
    const probe = startProbe({ platform, ctx, width: 390, height: 844, onTap: (cb) => (tapHandler = cb) });
    expect(tapHandler).toBeDefined();
    const press = async (label: string): Promise<void> => {
      const b = probe.buttons.find((x) => x.label === label);
      if (!b) throw new Error(`no button ${label}`);
      probe.tap(b.x + b.w / 2, b.y + b.h / 2);
      await settle();
    };
    const last = (): string => probe.log[0].replace(/^\d\d:\d\d:\d\d /, '');

    // Buttons sit below the capsule button (bottom 83).
    expect(Math.min(...probe.buttons.map((b) => b.y))).toBeGreaterThan(83);

    await press('存储读写');
    expect(last()).toBe('存储: 写入、读回、删除都正常');
    await press('登录');
    expect(last()).toBe('登录: {"anonymousCode":"anon-123"}');
    await press('激励视频');
    expect(last()).toBe('激励视频: {"ok":false,"reason":"unsupported"}'); // no ad unit configured
    await press('侧边栏（抖音）');
    expect(probe.log[1]).toContain('侧边栏: 有入口');
    expect(last()).toBe('打开侧边栏: true');
    await press('分享录屏（抖音）');
    expect(last()).toBe('分享录屏: 先录一段');
    await press('录屏开始/停止（抖音）');
    expect(last()).toBe('录屏: 开始，再点一次停止');
    await press('录屏开始/停止（抖音）');
    expect(last()).toBe('录屏结束: ttfile://temp/clip.mp4');
    await press('分享录屏（抖音）');
    expect(last()).toBe('分享录屏: true');
    await press('清空日志');
    expect(probe.log).toHaveLength(0);

    host.hide();
    expect(last()).toBe('切到后台');
    // The menu share was configured for the capsule menu.
    expect(host.calls.onShareAppMessage?.[0]).toMatchObject({ query: 'from=menu' });
  });

  it('reports a failure on screen instead of crashing', async () => {
    const host = fakeHost('wechat');
    host.fail.login = true;
    const probe = startProbe({ platform: createMiniGamePlatform(host.api, 'wechat'), ctx: fakeCtx().ctx, width: 390, height: 844, onTap: () => {} });
    const b = probe.buttons.find((x) => x.label === '登录');
    probe.tap((b?.x ?? 0) + 5, (b?.y ?? 0) + 5);
    await settle();
    expect(probe.log[0]).toContain('登录 出错: fake failure');
  });

  it('runs the unattended checks without opening share sheets', async () => {
    const host = fakeHost('wechat');
    const probe = startProbe({ platform: createMiniGamePlatform(host.api, 'wechat'), ctx: fakeCtx().ctx, width: 390, height: 844, onTap: () => {} });
    const results = await probe.runAuto(500);
    expect(results.map((r) => r.label)).toEqual(['屏幕与安全区', '启动参数', '存储读写', '震动', '登录', '预加载广告', '激励视频', '侧边栏（抖音）', '录屏开始/停止（抖音）']);
    expect(results.every((r) => !r.timedOut && r.lines.length > 0)).toBe(true);
    expect(results.find((r) => r.label === '存储读写')?.lines).toEqual(['存储: 写入、读回、删除都正常']);
    expect(results.find((r) => r.label === '侧边栏（抖音）')?.lines).toEqual(['侧边栏: 这个平台没有']);
    expect(host.calls.shareAppMessage).toBeUndefined();
  });

  it('posts the unattended results when built with a report address', async () => {
    const out = await build({
      entryPoints: [fileURLToPath(new URL('../src/main.ts', import.meta.url))],
      bundle: true,
      format: 'iife',
      target: 'es2017',
      write: false,
      logLevel: 'silent',
      define: { __PROBE_REPORT__: JSON.stringify('http://127.0.0.1:4318/report') },
    });
    const host = fakeHost('wechat');
    const canvas = { width: 0, height: 0, getContext: () => fakeCtx().ctx };
    const wx = { ...host.api, createCanvas: () => canvas, onTouchStart: () => {}, getSystemInfoSync: () => ({ SDKVersion: '3.8.0', platform: 'devtools', secret: 'x' }) };
    const quiet = { log: () => {} };
    runInNewContext(out.outputFiles[0].text, { wx, console: quiet, setTimeout, Date, JSON, Math, Promise, URLSearchParams, Object });
    await new Promise((r) => setTimeout(r, 1200));
    const sent = host.calls.request?.[0] as { url: string; method: string; data: { kind: string; system: object; results: { label: string }[] } };
    expect(sent.url).toBe('http://127.0.0.1:4318/report');
    expect(sent.method).toBe('POST');
    expect(sent.data.kind).toBe('wechat');
    expect(sent.data.system).toEqual({ SDKVersion: '3.8.0', platform: 'devtools' });
    expect(sent.data.results).toHaveLength(9);
  });

  it('boots the bundled game.js against a WeChat-like global', async () => {
    const out = await build({
      entryPoints: [fileURLToPath(new URL('../src/main.ts', import.meta.url))],
      bundle: true,
      format: 'iife',
      target: 'es2017',
      write: false,
      logLevel: 'silent',
    });
    const host = fakeHost('wechat');
    const { ctx, texts } = fakeCtx();
    const canvas = { width: 0, height: 0, getContext: () => ctx };
    let touch: ((e: { touches: { clientX: number; clientY: number }[] }) => void) | undefined;
    const wx = { ...host.api, createCanvas: () => canvas, onTouchStart: (cb: typeof touch) => (touch = cb) };
    runInNewContext(out.outputFiles[0].text, { wx, console, setTimeout, Date, JSON, Math, Promise, URLSearchParams });
    expect(canvas.width).toBe(390 * 3); // drawn at device resolution
    expect(texts).toContain('疯狂洗车行 · 平台层探针');
    expect(texts).toContain('平台：wechat');
    // First button: below the capsule (83) + header; tap it.
    touch?.({ touches: [{ clientX: 40, clientY: 150 }] });
    await settle();
    expect(texts.some((t) => t.includes('屏幕: {"width":390'))).toBe(true);
  });
});
