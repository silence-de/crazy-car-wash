// Small helpers for building the screen in code. Everything sits under one stage node whose origin is the
// screen's top-left corner; positions are given in screen coordinates with y pointing down.
import { Color, Graphics, Label, Layers, Node, UITransform } from 'cc';

export const INK = '#23374D';

export function color(hex: string, a = 255): Color {
  const c = new Color();
  c.fromHEX(hex);
  c.a = a;
  return c;
}

export function addNode(parent: Node, name: string, x = 0, y = 0): Node {
  const n = new Node(name);
  n.layer = Layers.Enum.UI_2D;
  parent.addChild(n);
  n.setPosition(x, -y);
  return n;
}

export function graphics(parent: Node, name: string): Graphics {
  const n = addNode(parent, name);
  n.addComponent(UITransform);
  return n.addComponent(Graphics);
}

export interface LabelOptions {
  size?: number;
  color?: string;
  bold?: boolean;
  /** 0 left, 0.5 centre, 1 right. */
  anchor?: number;
  /** Wrap at this width. */
  width?: number;
}

export function label(parent: Node, text: string, x: number, y: number, o: LabelOptions = {}): Label {
  const n = addNode(parent, 'label', x, y);
  const t = n.addComponent(UITransform);
  const anchor = o.anchor ?? 0;
  t.setAnchorPoint(anchor, 0.5);
  const l = n.addComponent(Label);
  l.fontSize = o.size ?? 16;
  l.lineHeight = Math.round((o.size ?? 16) * 1.3);
  l.isBold = !!o.bold;
  l.color = color(o.color ?? INK);
  l.horizontalAlign = anchor === 0 ? Label.HorizontalAlign.LEFT : anchor === 1 ? Label.HorizontalAlign.RIGHT : Label.HorizontalAlign.CENTER;
  if (o.width) {
    t.setAnchorPoint(anchor, 1);
    l.overflow = Label.Overflow.RESIZE_HEIGHT;
    t.width = o.width;
  }
  l.string = text;
  return l;
}

/** Screen rectangle, y down. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const inRect = (r: Rect, x: number, y: number): boolean => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/** Rounded rectangle in screen coordinates on a Graphics placed at the stage origin. */
export function roundRect(g: Graphics, r: Rect, radius: number): void {
  g.roundRect(r.x, -r.y - r.h, r.w, r.h, radius);
}

/** Dashed circle outline in screen coordinates; stroke it afterwards. */
export function dashedCircle(g: Graphics, x: number, y: number, r: number, dash = 6, gap = 5): void {
  const step = (dash + gap) / r;
  const len = dash / r;
  for (let a = 0; a + len <= Math.PI * 2; a += step) g.arc(x, -y, r, a, a + len, true);
}

/** A tappable button: drawn shape plus a centred label. */
export class Button {
  readonly node: Node;
  private readonly g: Graphics;
  readonly label: Label;

  constructor(
    parent: Node,
    readonly rect: Rect,
    text: string,
    private fill = '#FFD35C',
    size = 17,
  ) {
    this.node = addNode(parent, 'button');
    this.g = graphics(this.node, 'shape');
    this.label = label(this.node, text, rect.x + rect.w / 2, rect.y + rect.h / 2, { size, bold: true, anchor: 0.5 });
    this.draw();
  }

  set(text: string, fill = this.fill): void {
    this.label.string = text;
    this.fill = fill;
    this.draw();
  }

  private draw(): void {
    const g = this.g;
    g.clear();
    g.fillColor = color(this.fill);
    g.strokeColor = color(INK);
    g.lineWidth = 3;
    roundRect(g, this.rect, 14);
    g.fill();
    g.stroke();
  }

  hit(x: number, y: number): boolean {
    return this.node.active && inRect(this.rect, x, y);
  }
}
