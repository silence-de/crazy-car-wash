// A one-screen test bench for @ccw/platform: a button per capability, results logged on screen.
// Runs in the WeChat and Douyin developer tools, on phones via preview, and in tests with a fake canvas.
import type { Platform } from '@ccw/platform';

export interface ProbeEnv {
  platform: Platform;
  ctx: CanvasRenderingContext2D;
  /** Screen size in logical pixels (the context is already scaled for the pixel ratio). */
  width: number;
  height: number;
  /** Registers a tap handler with coordinates in logical pixels. */
  onTap(cb: (x: number, y: number) => void): void;
}

interface Button {
  label: string;
  run: () => void | Promise<void>;
  x: number;
  y: number;
  w: number;
  h: number;
}

const INK = '#23374D';
const CREAM = '#FFF4DD';
const LEMON = '#FFD35C';
const MAX_LOG = 14;

/** What one capability check wrote to the log during an unattended run. */
export interface ProbeResult {
  label: string;
  lines: string[];
  ms: number;
  timedOut: boolean;
}

export interface Probe {
  log: string[];
  buttons: { label: string; x: number; y: number; w: number; h: number }[];
  tap(x: number, y: number): void;
  /**
   * Runs every check that needs no one at the screen (no share sheets, no opened sidebar), one after
   * another, each given at most `timeoutMs`.
   */
  runAuto(timeoutMs?: number): Promise<ProbeResult[]>;
}

/** A button: label, what a tap does, and what an unattended run does (true: the same; omitted: skip). */
type Action = [string, () => void | Promise<void>, (true | (() => void | Promise<void>))?];

export function startProbe(env: ProbeEnv): Probe {
  const { platform: p, ctx, width, height } = env;
  const log: string[] = [];
  let lastVideo: string | null = null;

  let capture: string[] | null = null;
  const write = (line: string): void => {
    capture?.push(line);
    log.unshift(`${clock()} ${line}`);
    if (log.length > MAX_LOG) log.length = MAX_LOG;
    draw();
  };
  const show = (label: string, value: unknown): void => write(`${label}: ${short(value)}`);
  const guard = (label: string, fn: () => void | Promise<void>) => async (): Promise<void> => {
    try {
      await fn();
    } catch (err) {
      write(`${label} 出错: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const actions: Action[] = [
    ['屏幕与安全区', () => show('屏幕', p.screen()), true],
    ['启动参数', () => show('启动', p.launchInfo()), true],
    [
      '存储读写',
      () => {
        const key = 'ccw.probe';
        const value = `t${Date.now()}`;
        p.storage.set(key, value);
        const back = p.storage.get(key);
        p.storage.remove(key);
        write(`存储: ${back === value && p.storage.get(key) === null ? '写入、读回、删除都正常' : `异常，读回 ${String(back)}`}`);
      },
      true,
    ],
    [
      '震动',
      () => {
        p.vibrate('medium');
        write('震动: 已调用（手机上才有感觉）');
      },
      true,
    ],
    ['登录', async () => show('登录', await p.login()), true],
    [
      '预加载广告',
      () => {
        p.preloadRewardedAd('timeUp');
        write('广告: 已开始预加载');
      },
      true,
    ],
    ['激励视频', async () => show('激励视频', await p.showRewardedAd('timeUp')), true],
    ['分享', async () => show('分享', await p.share({ title: '疯狂洗车行 · 平台层探针', query: 'from=probe' }))],
    [
      '侧边栏（抖音）',
      async () => {
        if (!p.sidebar) return write('侧边栏: 这个平台没有');
        const ok = await p.sidebar.available();
        write(`侧边栏: ${ok ? '有入口，正在打开' : '这个宿主没有入口'}`);
        if (ok) show('打开侧边栏', await p.sidebar.open());
      },
      async () => write(`侧边栏: ${p.sidebar ? ((await p.sidebar.available()) ? '有入口' : '这个宿主没有入口') : '这个平台没有'}`),
    ],
    [
      '录屏开始/停止（抖音）',
      async () => {
        const r = p.recorder;
        if (!r) return write('录屏: 这个平台没有');
        if (!r.recording) {
          r.start(30);
          return write('录屏: 开始，再点一次停止');
        }
        lastVideo = await r.stop();
        show('录屏结束', lastVideo);
      },
      async () => {
        const r = p.recorder;
        if (!r) return write('录屏: 这个平台没有');
        r.start(30);
        await new Promise((done) => setTimeout(done, 2000));
        lastVideo = await r.stop();
        show('录屏 2 秒', lastVideo);
      },
    ],
    [
      '分享录屏（抖音）',
      async () => {
        if (!lastVideo) return write('分享录屏: 先录一段');
        show('分享录屏', await p.shareVideo({ title: '看我洗车！', videoPath: lastVideo, topics: ['疯狂洗车行'] }));
      },
    ],
    [
      '清空日志',
      () => {
        log.length = 0;
        draw();
      },
    ],
  ];

  // Two columns of buttons under the header, clear of the safe area and the capsule button.
  const screen = p.screen();
  const top = Math.max(screen.safeArea.top, screen.menuButton ? screen.menuButton.bottom : 0) + 56;
  const gap = 10;
  const bw = (width - 16 * 2 - gap) / 2;
  const bh = 40;
  const buttons: Button[] = actions.map(([label, run], i) => ({
    label,
    run: guard(label, run),
    x: 16 + (i % 2) * (bw + gap),
    y: top + Math.floor(i / 2) * (bh + gap),
    w: bw,
    h: bh,
  }));
  const logTop = top + Math.ceil(actions.length / 2) * (bh + gap) + 10;

  function draw(): void {
    ctx.fillStyle = CREAM;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = INK;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('疯狂洗车行 · 平台层探针', 16, top - 34);
    ctx.font = '13px sans-serif';
    ctx.fillText(`平台：${p.kind}`, 16, top - 12);
    for (const b of buttons) {
      ctx.fillStyle = LEMON;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = INK;
      ctx.textAlign = 'center';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2);
    }
    ctx.textAlign = 'left';
    ctx.font = '12px monospace';
    log.forEach((line, i) => ctx.fillText(line.slice(0, 48), 16, logTop + i * 18));
  }

  const tap = (x: number, y: number): void => {
    const b = buttons.find((btn) => x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h);
    if (b) void b.run();
  };

  const runAuto = async (timeoutMs = 4000): Promise<ProbeResult[]> => {
    const results: ProbeResult[] = [];
    for (const [label, run, auto] of actions) {
      if (!auto) continue;
      const lines: string[] = [];
      capture = lines;
      const t0 = Date.now();
      const done = guard(label, auto === true ? run : auto)().then(() => false);
      const timedOut = await Promise.race([done, new Promise<boolean>((r) => setTimeout(() => r(true), timeoutMs))]);
      capture = null;
      if (timedOut) write(`${label}: ${timeoutMs / 1000} 秒没有结果`);
      results.push({ label, lines, ms: Date.now() - t0, timedOut });
    }
    return results;
  };

  env.onTap(tap);
  p.onShow((info) => show('回到前台', info));
  p.onHide(() => write('切到后台'));
  p.setMenuShare(() => ({ title: '疯狂洗车行 · 平台层探针', query: 'from=menu' }));
  draw();
  write(`就绪：${p.kind}`);
  return { log, buttons: buttons.map(({ label, x, y, w, h }) => ({ label, x, y, w, h })), tap, runAuto };
}

function clock(): string {
  const d = new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function short(v: unknown): string {
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s === undefined ? String(v) : s;
}
