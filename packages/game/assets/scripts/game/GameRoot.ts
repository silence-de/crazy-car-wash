// The first playable slice: business days from @ccw/core drawn with Cocos. Cars drive in, the player
// scrubs them with a finger, coins and messages pop, and a results panel opens the next day.
import { _decorator, Component, EventTouch, Graphics, input, Input, Node, ResolutionPolicy, sys, view } from 'cc';
import {
  BusinessDay,
  forecastEvent,
  NEW_DIRT,
  SaveStore,
  todayKey,
  TUNING,
  type Customer,
  type DayEvent,
  type DaySummary,
  type WashCar,
} from '../lib/core/index';
import { createPlatform, type Platform } from '../lib/platform/index';
import { Art } from './art';
import { CarView } from './CarView';
import { Hud } from './Hud';
import { Panel } from './Panel';
import { DataTexture, makeNoise } from './textures';
import { addNode, color, dashedCircle, graphics, INK } from './ui';

const { ccclass } = _decorator;

const DESIGN_W = 390;
const DESIGN_H = 844;

const HINTS: Record<string, string> = {
  foam: '太顽固了！先用【泡沫】盖住软化，再冲',
  scraper: '小广告冲不掉，换【刮刀】撕下来',
  polishMud: '先把泥巴冲干净，再抛光',
  noWax: '这辆车不需要打蜡哦',
};

@ccclass('GameRoot')
export class GameRoot extends Component {
  private W = DESIGN_W;
  private H = DESIGN_H;
  private stage!: Node;
  private world!: Node;
  private fx!: Graphics;
  private hud!: Hud;
  private overlay!: Node;
  private panel: Panel | null = null;
  private platform!: Platform;
  private store!: SaveStore;
  private art: Art | null = null;
  private noise: DataTexture | null = null;
  private day: BusinessDay | null = null;
  private view: CarView | null = null;
  private viewCar: WashCar | null = null;
  private touchId: number | null = null;
  private elapsed = 0;
  /** Leftover-dirt rings near the end of a car, refreshed a few times a second. */
  private spots: ReturnType<WashCar['remainingSpots']> | null = null;
  private spotT = 0;

  onLoad(): void {
    view.setDesignResolutionSize(DESIGN_W, DESIGN_H, ResolutionPolicy.FIXED_WIDTH);
    const size = view.getVisibleSize();
    this.W = size.width;
    this.H = size.height;
    const safe = sys.getSafeAreaRect();
    const safeTop = Math.max(0, this.H - (safe.y + safe.height));
    const safeBottom = Math.max(0, safe.y);
    this.platform = createPlatform();

    this.stage = addNode(this.node, 'stage');
    this.stage.setPosition(-this.W / 2, this.H / 2);
    this.drawBackground();
    this.world = addNode(this.stage, 'world');
    this.fx = graphics(this.stage, 'fx');
    this.hud = new Hud(this.stage, this.W, this.H, Math.max(safeTop, this.capsuleBottom()), safeBottom);
    this.overlay = addNode(this.stage, 'overlay');

    this.store = new SaveStore(this.platform.storage);
    this.store.load();
    this.platform.onHide(() => {
      this.day?.pointerUp();
      this.store.save();
    });

    input.on(Input.EventType.TOUCH_START, this.onTouchStart, this);
    input.on(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
    input.on(Input.EventType.TOUCH_END, this.onTouchEnd, this);
    input.on(Input.EventType.TOUCH_CANCEL, this.onTouchEnd, this);

    void this.boot();
  }

  onDestroy(): void {
    input.off(Input.EventType.TOUCH_START, this.onTouchStart, this);
    input.off(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
    input.off(Input.EventType.TOUCH_END, this.onTouchEnd, this);
    input.off(Input.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
  }

  /**
   * Bottom of the mini-game capsule row in design units, 0 where there is none. The HUD starts below it:
   * WeChat also puts a "more games" button beside the capsule that briefly reaches the middle of the row.
   */
  private capsuleBottom(): number {
    if (this.platform.kind === 'web') return 0;
    const s = this.platform.screen();
    // WeChat DevTools reports no capsule rect; fall back to the standard 32 px button 4 px under the status bar.
    const bottom = s.menuButton ? s.menuButton.bottom : s.safeArea.top + 36;
    return (bottom * this.W) / s.width;
  }

  private async boot(): Promise<void> {
    try {
      this.art = await Art.load();
    } catch (err) {
      this.hud.toast(`美术资源加载失败：${err instanceof Error ? err.message : String(err)}`, 60);
      return;
    }
    this.noise = makeNoise();
    this.startDay();
  }

  // ---------------------------------------------------------------- days

  private startDay(): void {
    this.closePanel();
    const s = this.store.data;
    this.day = new BusinessDay({
      save: s,
      today: todayKey(new Date()),
      seed: (Date.now() ^ (s.day * 7919)) >>> 0,
      event: forecastEvent(s),
      viewport: { width: this.W, height: this.H, top: this.hud.bayTop, bottom: this.hud.bayBottom },
    });
    const d = this.day;
    if (d.tutorial) this.hud.toast('开张大吉！第 1 天', 2.5);
    else if (d.timed) this.hud.toast(`第 ${d.day} 天 · ${d.challenge ? `挑战：${d.challenge.name}` : d.event.name} · 目标 ¥${d.plan.goal}`, 3);
  }

  update(dt: number): void {
    const day = this.day;
    if (!day || !this.art) return;
    this.elapsed += dt;
    day.update(Math.min(dt, 0.05));
    for (const e of day.takeEvents()) this.onEvent(e);
    this.syncCar(day);
    this.fx.clear();
    this.drawGuides(day, dt);
    this.drawTool(day);
    this.hud.refresh(day, this.store.data, dt);
  }

  private syncCar(day: BusinessDay): void {
    const b = day.bay;
    if (b.car !== this.viewCar) {
      this.view?.destroy();
      this.view = null;
      this.viewCar = b.car;
      if (b.car && b.cur) void this.buildView(b.car, b.cur);
    }
    this.view?.sync(b);
  }

  private async buildView(car: WashCar, cur: Customer): Promise<void> {
    const art = this.art;
    const noise = this.noise;
    if (!art || !noise) return;
    const carArt = await art.car(cur.type);
    const head = await (art.head(cur.species, cur.color, carArt.open ? 'open' : 'glass') ?? Promise.resolve(null));
    if (this.viewCar !== car) return;
    this.view = new CarView(this.world, art, carArt, car, cur, noise, head);
  }

  private onEvent(e: DayEvent): void {
    switch (e.type) {
      case 'save':
        this.store.save();
        break;
      case 'coach':
        if (e.key === 'first') this.hud.toast('按住车身来回拖动，用水枪冲掉泥巴！', 4);
        else if (e.key) {
          const info = NEW_DIRT[e.key];
          if (info) this.hud.toast(`${info.title}\n${info.text}`, 4.5);
        } else if (e.cleared === 'first') this.hud.toast('漂亮！每洗完一个部位都会叮一声，洗得越快金币越多', 3);
        break;
      case 'hint':
        this.hud.toast(HINTS[e.kind] ?? '', 2);
        break;
      case 'finish':
        if (!e.background) this.hud.toast(`${e.payout.stars === 3 ? '完美！' : e.payout.stars === 2 ? '干净！' : '洗好啦'} +¥${e.payout.total}`, 2);
        this.platform.vibrate('medium');
        break;
      case 'segment':
        this.hud.toast('前面洗好啦！车子往前挪～', 1.6);
        break;
      case 'goalStar':
        this.hud.toast(['达标！', '★★ 两星！', '★★★ 三星！'][e.index], 1.8);
        break;
      case 'rush':
        if (e.on) this.hud.toast('超压！水柱变粗，冲洗加倍', 1.6);
        break;
      case 'flow':
        this.hud.toast(`${e.text} 连洗 ×${e.n} +¥${e.coins}`, 1.4);
        break;
      case 'levelUp':
        this.hud.toast(`店铺升到 Lv.${e.level}！`, 2.2);
        break;
      case 'treasure':
        if (e.kind === 'coin') this.hud.toast(`找到硬币 +¥${e.value}`, 1.2);
        else if (e.kind === 'lost') this.hud.toast(`找到失物！小费 +¥${e.value}`, 2);
        else this.hud.toast(`收集到宝物${e.first ? '（新）' : ''}`, 1.6);
        break;
      case 'walkout':
        this.hud.toast(`${e.customer.name}：${e.line}`, 2);
        break;
      case 'timeUp':
        this.showTimeUp(e.missing);
        break;
      case 'dayEnd':
        this.showResults(e.summary);
        break;
      default:
        break;
    }
  }

  private closePanel(): void {
    this.panel?.destroy();
    this.panel = null;
  }

  private showTimeUp(missing: number): void {
    const day = this.day;
    if (!day) return;
    const cards = this.store.data.props.time ?? 0;
    const buttons = [];
    if (cards > 0) {
      buttons.push({
        text: `用加时卡 +${TUNING.timeAd} 秒（剩 ${cards} 张）`,
        onTap: () => {
          this.closePanel();
          day.useTimeCard();
        },
      });
    }
    buttons.push({ text: '结束营业', fill: '#FFFFFF', onTap: () => day.end(false) });
    this.closePanel();
    this.panel = new Panel(this.overlay, this.W, this.H, '打烊时间到！', [`离今天的目标还差 ¥${missing}`], buttons);
  }

  private showResults(sum: DaySummary): void {
    this.closePanel();
    const lines = [
      `今天收入 ¥${sum.earned}${sum.timed ? `（目标 ¥${sum.goal}）` : ''}`,
      `洗了 ${sum.served} 辆车${sum.lost ? `，跑了 ${sum.lost} 位客人` : ''}`,
      sum.passed ? `${'★'.repeat(sum.dayStars)}${'☆'.repeat(3 - sum.dayStars)}` : '没达标，钱照样存进钱包',
    ];
    if (sum.levelUps.length) lines.push(`店铺升到 Lv.${sum.levelUps[sum.levelUps.length - 1]}`);
    const next = this.store.data.day;
    this.panel = new Panel(this.overlay, this.W, this.H, sum.passed ? '打烊啦！' : '差一点点！', lines, [
      { text: sum.passed ? `开始第 ${next} 天` : '再来一次', onTap: () => this.startDay() },
    ]);
  }

  // ---------------------------------------------------------------- input

  private toScreen(e: EventTouch): [number, number] {
    const p = e.getUILocation();
    return [p.x, this.H - p.y];
  }

  private onTouchStart(e: EventTouch): void {
    const [x, y] = this.toScreen(e);
    if (this.panel) {
      this.panel.tap(x, y);
      return;
    }
    const day = this.day;
    if (!day) return;
    const tool = this.hud.toolAt(x, y);
    if (tool) {
      if (!day.selectTool(tool)) this.hud.toast('还没解锁', 1.2);
      return;
    }
    if (this.touchId !== null) return;
    this.touchId = e.getID();
    day.pointerDown(x, y);
  }

  private onTouchMove(e: EventTouch): void {
    if (e.getID() !== this.touchId) return;
    const [x, y] = this.toScreen(e);
    this.day?.pointerMove(x, y);
  }

  private onTouchEnd(e: EventTouch): void {
    if (e.getID() !== this.touchId) return;
    this.touchId = null;
    this.day?.pointerUp();
  }

  // ---------------------------------------------------------------- drawing

  private drawBackground(): void {
    const g = graphics(this.stage, 'background');
    const { W, H } = this;
    g.fillColor = color('#E3EDEF');
    g.rect(0, -H, W, H);
    g.fill();
    g.strokeColor = color(INK, 18);
    g.lineWidth = 2;
    for (let x = (W / 2) % 46; x < W; x += 46) {
      g.moveTo(x, 0);
      g.lineTo(x, -H);
    }
    for (let y = 0; y < H; y += 46) {
      g.moveTo(0, -y);
      g.lineTo(W, -y);
    }
    g.stroke();
    const lane = Math.min(W - 70, 300);
    g.fillColor = color(INK, 12);
    g.roundRect((W - lane) / 2, -H - 20, lane, H + 40, 28);
    g.fill();
    g.strokeColor = color('#FFD35C', 230);
    g.lineWidth = 5;
    for (const x of [(W - lane) / 2 + 8, (W + lane) / 2 - 8]) {
      for (let y = 0; y < H; y += 32) {
        g.moveTo(x, -y);
        g.lineTo(x, -(y + 18));
      }
    }
    g.stroke();
  }

  /**
   * Rings over the dirt that is left, as in the prototype: dashed white rings on the last spots once a car
   * is nearly clean, and a coral ring on the dirtiest spot when the player stops scrubbing for a while.
   */
  private drawGuides(day: BusinessDay, dt: number): void {
    const b = day.bay;
    const car = b.car;
    if (!car || b.state !== 'washing' || day.slideT > 0) {
      this.spots = null;
      return;
    }
    const g = this.fx;
    if (b.lastProgress > 0.88) {
      this.spotT -= dt;
      if (this.spotT <= 0 || !this.spots) {
        this.spotT = 0.4;
        this.spots = car.remainingSpots(...day.visibleRange(), 3);
      }
      const k = (Math.sin(this.elapsed * 7) + 1) / 2;
      g.strokeColor = color('#FFFFFF', Math.round(255 * (0.55 + k * 0.45)));
      g.lineWidth = 2.5;
      for (const [sx, sy] of this.spots) {
        const [x, y] = day.toScreen(b, sx, sy);
        dashedCircle(g, x, y, 18 + k * 6);
      }
      g.stroke();
      return;
    }
    this.spots = null;
    if (b.idleT <= 4.5 || day.pointer.down) return;
    const spot = car.dirtiestSpot(...day.visibleRange());
    if (!spot) return;
    const k = (Math.sin(this.elapsed * 6) + 1) / 2;
    const [x, y] = day.toScreen(b, spot[0], spot[1]);
    g.strokeColor = color('#FF7F66', Math.round(255 * (0.5 + k * 0.5)));
    g.lineWidth = 3;
    g.circle(x, -y, 16 + k * 8);
    g.stroke();
  }

  private drawTool(day: BusinessDay): void {
    const g = this.fx;
    const p = day.pointer;
    if (!p.down || day.bay.state !== 'washing' || day.slideT > 0) return;
    const st = day.stats;
    const rush = day.rushT > 0;
    const { x, y } = p;
    if (day.tool === 'water' || day.tool === 'foam') {
      const water = day.tool === 'water';
      const r = (water ? st.waterR : st.foamR) * (rush ? TUNING.rushBoost.radius : 1);
      const nx = x + 34;
      const ny = y + 56;
      const a = Math.atan2(y - ny, x - nx) + Math.PI / 2;
      const px = Math.cos(a);
      const py = Math.sin(a);
      g.fillColor = water ? color('#C8EEFF', 210) : color('#FFFFFF', 225);
      g.moveTo(nx + px * 4, -(ny + py * 4));
      g.lineTo(x + px * r * 0.62, -(y + py * r * 0.62));
      g.lineTo(x - px * r * 0.62, -(y - py * r * 0.62));
      g.lineTo(nx - px * 4, -(ny - py * 4));
      g.close();
      g.fill();
      g.strokeColor = color('#FFFFFF', 230);
      g.lineWidth = 2.5;
      g.circle(x, -y, r * 0.9);
      g.stroke();
      g.strokeColor = color(INK);
      g.lineWidth = 9;
      g.moveTo(nx, -ny);
      g.lineTo(nx + 30, -(ny + 52));
      g.stroke();
      g.strokeColor = water ? color('#9AA7B4') : color('#F49AC0');
      g.lineWidth = 5;
      g.moveTo(nx, -ny);
      g.lineTo(nx + 30, -(ny + 52));
      g.stroke();
    } else if (day.tool === 'scraper') {
      g.fillColor = color('#DCE3EA');
      g.strokeColor = color(INK);
      g.lineWidth = 2.5;
      g.roundRect(x - 24, -y - 6, 48, 12, 3);
      g.fill();
      g.stroke();
      g.fillColor = color('#FFD35C');
      g.roundRect(x - 8, -y - 36, 16, 30, 6);
      g.fill();
      g.stroke();
    } else {
      g.fillColor = color('#FFE9A6', 220);
      g.strokeColor = color(INK);
      g.lineWidth = 2.5;
      g.circle(x, -y, st.polishR);
      g.fill();
      g.stroke();
    }
  }
}
