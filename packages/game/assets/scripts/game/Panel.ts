// A modal panel over the game: dimmed background, a card with lines of text and buttons.
import { Node } from 'cc';
import { addNode, Button, color, graphics, INK, label, roundRect } from './ui';

export interface PanelButton {
  text: string;
  fill?: string;
  onTap: () => void;
}

export class Panel {
  readonly node: Node;
  private readonly buttons: { button: Button; onTap: () => void }[] = [];

  constructor(parent: Node, W: number, H: number, title: string, lines: string[], buttons: PanelButton[]) {
    this.node = addNode(parent, 'panel');
    const dim = graphics(this.node, 'dim');
    dim.fillColor = color(INK, 140);
    dim.rect(0, -H, W, H);
    dim.fill();
    const cardH = 120 + lines.length * 26 + buttons.length * 64;
    const card = { x: 24, y: (H - cardH) / 2, w: W - 48, h: cardH };
    const g = graphics(this.node, 'card');
    g.fillColor = color('#FFF8E8');
    g.strokeColor = color(INK);
    g.lineWidth = 4;
    roundRect(g, card, 22);
    g.fill();
    g.stroke();
    label(this.node, title, W / 2, card.y + 40, { size: 24, bold: true, anchor: 0.5 });
    lines.forEach((t, i) => label(this.node, t, W / 2, card.y + 82 + i * 26, { size: 16, anchor: 0.5, color: '#3A4E63' }));
    buttons.forEach((b, i) => {
      const rect = { x: card.x + 24, y: card.y + 96 + lines.length * 26 + i * 64, w: card.w - 48, h: 52 };
      this.buttons.push({ button: new Button(this.node, rect, b.text, b.fill ?? '#FFD35C', 18), onTap: b.onTap });
    });
  }

  /** Handles a tap; the panel swallows every tap while it is open. */
  tap(x: number, y: number): void {
    this.buttons.find((b) => b.button.hit(x, y))?.onTap();
  }

  destroy(): void {
    this.node.destroy();
  }
}
