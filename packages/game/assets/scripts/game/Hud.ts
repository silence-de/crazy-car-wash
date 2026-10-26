// The heads-up display around the wash bay: day and clock, earnings against the goal, the customer,
// the car's progress, the tool bar and short messages.
import { Graphics, Label, Node } from 'cc';
import { CARS, TOOLS, starsFor, toolUnlocked, type BusinessDay, type SaveData, type ToolId } from '../lib/core/index';
import { addNode, Button, color, graphics, INK, label, roundRect, type Rect } from './ui';

const TOOL_LABEL: Record<ToolId, string> = { water: '水枪', scraper: '刮刀', foam: '泡沫', polisher: '抛光' };

export class Hud {
  readonly node: Node;
  /** Free band for the cars, y down. */
  readonly bayTop: number;
  readonly bayBottom: number;
  private readonly dayLabel: Label;
  private readonly clock: Label;
  private readonly coins: Label;
  private readonly goal: Label;
  private readonly goalBar: Graphics;
  private readonly goalRect: Rect;
  private readonly customer: Label;
  private readonly line: Label;
  private readonly progress: Label;
  private readonly progBar: Graphics;
  private readonly progRect: Rect;
  private readonly tools: { id: ToolId; button: Button }[] = [];
  private readonly toastLabel: Label;
  private toastT = 0;

  constructor(parent: Node, readonly W: number, readonly H: number, safeTop: number, safeBottom: number) {
    this.node = addNode(parent, 'hud');
    const top = safeTop + 10;
    this.dayLabel = label(this.node, '', 16, top + 12, { size: 18, bold: true });
    this.clock = label(this.node, '', W / 2, top + 12, { size: 18, bold: true, anchor: 0.5 });
    this.coins = label(this.node, '', W - 16, top + 12, { size: 18, bold: true, anchor: 1, color: '#B7791F' });
    this.goal = label(this.node, '', 16, top + 40, { size: 14 });
    this.goalRect = { x: 16, y: top + 52, w: W - 32, h: 8 };
    this.goalBar = graphics(this.node, 'goalBar');
    // customer card
    const card = graphics(this.node, 'card');
    const cardRect = { x: 12, y: top + 66, w: W - 24, h: 64 };
    card.fillColor = color('#FFFFFF', 230);
    card.strokeColor = color(INK, 60);
    card.lineWidth = 2;
    roundRect(card, cardRect, 14);
    card.fill();
    card.stroke();
    this.customer = label(this.node, '', 26, cardRect.y + 18, { size: 16, bold: true });
    this.line = label(this.node, '', 26, cardRect.y + 32, { size: 13, width: W - 52, color: '#3A4E63' });
    this.bayTop = cardRect.y + cardRect.h + 8;
    // tool bar
    const barH = 60;
    const barY = H - safeBottom - barH - 14;
    const gap = 10;
    const bw = (W - 24 - gap * 3) / 4;
    TOOLS.forEach((t, i) => {
      const button = new Button(this.node, { x: 12 + i * (bw + gap), y: barY, w: bw, h: barH }, TOOL_LABEL[t.id], '#FFFFFF', 16);
      this.tools.push({ id: t.id, button });
    });
    this.progRect = { x: 16, y: barY - 22, w: W - 32, h: 10 };
    this.progBar = graphics(this.node, 'progBar');
    this.progress = label(this.node, '', W / 2, barY - 36, { size: 13, anchor: 0.5, color: '#3A4E63' });
    this.bayBottom = barY - 44;
    this.toastLabel = label(this.node, '', W / 2, this.bayTop + 24, { size: 18, bold: true, anchor: 0.5, width: W - 60 });
  }

  toolAt(x: number, y: number): ToolId | null {
    return this.tools.find((t) => t.button.hit(x, y))?.id ?? null;
  }

  toast(text: string, seconds = 2.2): void {
    this.toastLabel.string = text.replace(/<[^>]+>/g, '');
    this.toastT = seconds;
  }

  refresh(day: BusinessDay, save: SaveData, dt: number): void {
    this.dayLabel.string = `第 ${day.day} 天`;
    if (day.timed) {
      const t = Math.max(0, Math.ceil(day.timeLeft));
      this.clock.string = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
      this.clock.color = color(t <= 10 ? '#E5484D' : INK);
    } else this.clock.string = '';
    this.coins.string = `¥${save.coins}`;
    const earned = Math.floor(day.earned);
    this.goal.string = day.timed ? `今天 ¥${earned} · 目标 ¥${day.plan.goal}（★★★ ¥${day.plan.stars[2]}）` : `今天 ¥${earned}`;
    const g = this.goalBar;
    g.clear();
    if (day.timed) {
      g.fillColor = color(INK, 40);
      roundRect(g, this.goalRect, 4);
      g.fill();
      const k = Math.min(1, day.earned / day.plan.stars[2]);
      g.fillColor = color(day.earned >= day.plan.goal ? '#6ED3A3' : '#FFD35C');
      roundRect(g, { ...this.goalRect, w: Math.max(8, this.goalRect.w * k) }, 4);
      g.fill();
    }

    const b = day.bay;
    const c = b.cur;
    if (c) {
      const req = c.request ? ` · ${c.request.label}` : '';
      this.customer.string = `${c.name} · ${CARS[c.type].name} · ¥${c.price}${req}`;
      this.line.string = c.line;
    } else {
      this.customer.string = day.queue.length ? `排队 ${day.queue.length} 位` : '等客人来…';
      this.line.string = '';
    }
    const p = b.car ? b.car.progress() : 0;
    const pg = this.progBar;
    pg.clear();
    if (b.car && b.state === 'washing') {
      const stars = starsFor(b.washT, b.par);
      this.progress.string = `洗净 ${Math.min(99, Math.floor(p * 100))}%  ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}  ${Math.floor(b.washT)}s / ${b.par}s`;
      pg.fillColor = color(INK, 40);
      roundRect(pg, this.progRect, 5);
      pg.fill();
      pg.fillColor = color('#67C2EE');
      roundRect(pg, { ...this.progRect, w: Math.max(10, this.progRect.w * p) }, 5);
      pg.fill();
    } else this.progress.string = '';

    for (const t of this.tools) {
      const unlocked = toolUnlocked(save, t.id);
      const lock = TOOLS.find((x) => x.id === t.id)?.unlock ?? 1;
      t.button.set(unlocked ? TOOL_LABEL[t.id] : `Lv.${lock}`, !unlocked ? '#D6DEE3' : day.tool === t.id ? '#FFD35C' : '#FFFFFF');
    }

    if (this.toastT > 0) {
      this.toastT -= dt;
      this.toastLabel.node.active = true;
      const a = Math.min(1, this.toastT / 0.4);
      this.toastLabel.color = color(INK, Math.round(255 * a));
      if (this.toastT <= 0) this.toastLabel.node.active = false;
    }
  }
}
