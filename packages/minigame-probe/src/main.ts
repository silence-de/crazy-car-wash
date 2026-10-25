// Entry point for the WeChat / Douyin mini-game build: create the screen canvas, wire touches, start the probe.
import { createPlatform, type MiniGameApi } from '@ccw/platform';
import { startProbe } from './probe';

interface TouchEventLike {
  touches?: { clientX: number; clientY: number }[];
  changedTouches?: { clientX: number; clientY: number }[];
}

interface CanvasHost extends MiniGameApi {
  createCanvas(): HTMLCanvasElement;
  onTouchStart(cb: (e: TouchEventLike) => void): void;
}

declare const wx: CanvasHost | undefined;
declare const tt: CanvasHost | undefined;

// Fill these in from each platform's ad console to test real rewarded videos.
const AD_UNITS = {
  wechat: { timeUp: '' },
  douyin: { timeUp: '' },
};

const hosts = {
  wx: typeof wx !== 'undefined' ? wx : undefined,
  tt: typeof tt !== 'undefined' ? tt : undefined,
};
const host = hosts.tt ?? hosts.wx;
if (!host) throw new Error('No mini-game host (wx / tt) found');

const platform = createPlatform({ adUnits: AD_UNITS }, hosts);
const { width, height, pixelRatio } = platform.screen();

// The first createCanvas() call returns the on-screen canvas. Draw at device resolution, think in logical pixels.
const canvas = host.createCanvas();
canvas.width = Math.round(width * pixelRatio);
canvas.height = Math.round(height * pixelRatio);
const ctx = canvas.getContext('2d');
if (!ctx) throw new Error('2D context unavailable');
ctx.scale(pixelRatio, pixelRatio);

startProbe({
  platform,
  ctx,
  width,
  height,
  onTap(cb) {
    host.onTouchStart((e) => {
      const t = e.touches?.[0] ?? e.changedTouches?.[0];
      if (t) cb(t.clientX, t.clientY);
    });
  },
});
