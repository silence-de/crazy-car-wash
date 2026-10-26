// One car on screen: body (tinted with the paint), details, driver, dirt and grime objects, following a
// bay of the business day. Car units become art pixels at the bake scale; the node scale fits the layout.
import { Color, Graphics, Layers, Material, Node, Sprite, SpriteFrame, UITransform, Vec4 } from 'cc';
import type { Bay, Customer, DirtObject, WashCar } from '../lib/core/index';
import { CS } from '../lib/core/index';
import type { Art, CarArt } from './art';
import { DataTexture, NOISE_SIZE } from './textures';

const addNode = (parent: Node, name: string): Node => {
  const n = new Node(name);
  n.layer = Layers.Enum.UI_2D;
  parent.addChild(n);
  return n;
};

const spriteNode = (parent: Node, name: string, frame: SpriteFrame): Sprite => {
  const n = addNode(parent, name);
  n.addComponent(UITransform);
  const s = n.addComponent(Sprite);
  s.trim = false;
  s.sizeMode = Sprite.SizeMode.RAW;
  s.spriteFrame = frame;
  return s;
};

const hex = (h: string, a = 255): Color => {
  const c = new Color();
  Color.fromHEX(c, h);
  c.a = a;
  return c;
};

export class CarView {
  readonly node: Node;
  private readonly S: number;
  private readonly left: DataTexture;
  private readonly art: DataTexture;
  private readonly material: Material;
  private readonly objects: Graphics;
  private readonly grid: { ox: number; oy: number };

  constructor(
    parent: Node,
    art: Art,
    carArt: CarArt,
    readonly car: WashCar,
    customer: Customer,
    noise: DataTexture,
    head: SpriteFrame | null,
  ) {
    const S = (this.S = art.manifest.scale);
    const g = car.g;
    this.node = addNode(parent, `car-${customer.id}`);
    const paint = hex(customer.paint);

    const body = spriteNode(this.node, 'body', carArt.body);
    body.customMaterial = art.bodyMaterial;
    body.color = paint;
    spriteNode(this.node, 'detail', carArt.detail);

    // closed cars: the driver sits behind the windscreen, under the dirt
    const seat = carArt.driver;
    const placeHead = (frame: SpriteFrame, alpha: number): void => {
      if (!seat) return;
      const s = spriteNode(this.node, 'driver', frame);
      s.node.setPosition(seat[0] * S, -seat[1] * S);
      const k = seat[2] / art.manifest.headR;
      s.node.setScale(k, k);
      s.color = new Color(255, 255, 255, alpha);
    };
    if (head && !carArt.open) placeHead(head, 220);

    // dirt: the starting artwork per 1-unit sample, the share left per cell
    this.grid = { ox: g.ox, oy: g.oy };
    this.art = new DataTexture(g.sw, g.sh);
    const a = this.art.data;
    const dull = car.art.dull;
    for (let s = 0; s < g.sw * g.sh; s++) {
      a[s * 4] = car.art.mud[s];
      a[s * 4 + 1] = car.art.film[s];
      a[s * 4 + 2] = dull ? dull[s] : 0;
      a[s * 4 + 3] = g.clip[s] ? 255 : 0;
    }
    this.art.upload();
    this.left = new DataTexture(g.cols, g.rows);
    this.fillLeft();
    this.material = new Material();
    this.material.initialize({ effectAsset: art.dirtEffect });
    this.material.setProperty('artTex', this.art.texture);
    this.material.setProperty('noiseTex', noise.texture);
    this.material.setProperty('noiseScale', new Vec4(g.sw / NOISE_SIZE, g.sh / NOISE_SIZE, 0, 0));
    const dirtNode = addNode(this.node, 'dirt');
    dirtNode.addComponent(UITransform).setContentSize(g.cols * CS * S, g.rows * CS * S);
    const dirt = dirtNode.addComponent(Sprite);
    dirt.trim = false;
    dirt.sizeMode = Sprite.SizeMode.CUSTOM;
    dirt.spriteFrame = this.left.frame;
    dirt.customMaterial = this.material;
    dirt.color = paint;
    dirtNode.setPosition((g.ox + (g.cols * CS) / 2) * S, -(g.oy + (g.rows * CS) / 2) * S);

    const objects = addNode(this.node, 'objects');
    objects.addComponent(UITransform);
    this.objects = objects.addComponent(Graphics);

    // open vehicles: the driver rides on top and stays clean
    if (head && carArt.open) placeHead(head, 255);
  }

  /** Share of the starting dirt left per cell, and the foam. */
  private fillLeft(): void {
    const { mud, film, foam, dull } = this.car;
    const d = this.left.data;
    const n = this.car.g.cols * this.car.g.rows;
    for (let i = 0; i < n; i++) {
      d[i * 4] = Math.round(Math.min(1, mud.ratio(i)) * 255);
      d[i * 4 + 1] = Math.round(Math.min(1, film.ratio(i)) * 255);
      d[i * 4 + 2] = Math.round(Math.min(1, foam.amt[i]) * 255);
      d[i * 4 + 3] = dull ? Math.round(Math.min(1, dull.ratio(i)) * 255) : 0;
    }
    this.left.upload();
  }

  /** Follows the bay: position, scale, dirt and objects. */
  sync(bay: Bay): void {
    const L = bay.layout;
    if (!L) return;
    const k = L.s / this.S;
    this.node.setPosition(bay.carPos.x, -bay.carPos.y);
    this.node.setScale(k, k);
    const car = this.car;
    const changed = [car.mud.takeDirty(), car.film.takeDirty(), car.foam.takeDirty(), car.dull?.takeDirty()].some((r) => !!r);
    if (changed) this.fillLeft();
    this.drawObjects();
  }

  private drawObjects(): void {
    const g = this.objects;
    const S = this.S;
    g.clear();
    for (const o of this.car.objects) {
      if (o.dead && o.kind !== 'treasure') continue;
      drawObject(g, o, S);
    }
  }

  destroy(): void {
    this.node.destroy();
    this.left.destroy();
    this.art.destroy();
    this.material.destroy();
  }
}

// ---------------------------------------------------------------- grime objects

const C = {
  ink: hex('#23374D'),
  caked: hex('#7A5634'),
  cakedDark: hex('#523822'),
  poop: hex('#F4F1EA'),
  poopInner: hex('#CFC9B4'),
  oil: hex('#3C342C', 220),
  oilSheen: hex('#7FB8C9', 90),
  bug: hex('#E5484D'),
  coin: hex('#FFD35C'),
  coinEdge: hex('#C9952B'),
  item: hex('#A894EE'),
};

/** Points of a polygon given relative to (cx, cy), in art pixels with y up. */
function polygon(g: Graphics, pts: readonly (readonly [number, number])[], cx: number, cy: number, S: number): void {
  pts.forEach(([x, y], i) => (i ? g.lineTo((cx + x) * S, -(cy + y) * S) : g.moveTo((cx + x) * S, -(cy + y) * S)));
  g.close();
}

function rotatedEllipse(g: Graphics, cx: number, cy: number, rx: number, ry: number, rot: number, S: number): void {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  for (let i = 0; i <= 16; i++) {
    const t = (i / 16) * Math.PI * 2;
    const x = Math.cos(t) * rx;
    const y = Math.sin(t) * ry;
    const px = (cx + x * c - y * s) * S;
    const py = -(cy + x * s + y * c) * S;
    if (i) g.lineTo(px, py);
    else g.moveTo(px, py);
  }
  g.close();
}

function drawObject(g: Graphics, o: DirtObject, S: number): void {
  switch (o.kind) {
    case 'leaf': {
      g.fillColor = hex(o.color);
      rotatedEllipse(g, o.x, o.y, o.r, o.r * 0.55, o.rot, S);
      g.fill();
      break;
    }
    case 'sticker': {
      const a = Math.round(255 * (1 - o.peel * 0.7));
      g.fillColor = hex(o.color, a);
      g.strokeColor = hex(o.ink, a);
      g.lineWidth = 2 * S;
      const c = Math.cos(o.rot);
      const s = Math.sin(o.rot);
      const corners: [number, number][] = [
        [-o.w / 2, -o.h / 2],
        [o.w / 2, -o.h / 2],
        [o.w / 2, o.h / 2],
        [-o.w / 2, o.h / 2],
      ];
      polygon(
        g,
        corners.map(([x, y]) => [x * c - y * s, x * s + y * c] as [number, number]),
        o.x,
        o.y,
        S,
      );
      g.fill();
      g.stroke();
      break;
    }
    case 'caked': {
      g.fillColor = o.softened ? hex('#9C7A58') : C.caked;
      polygon(g, o.outline, o.x, o.y, S);
      g.fill();
      g.strokeColor = C.cakedDark;
      g.lineWidth = 1.5 * S;
      g.stroke();
      break;
    }
    case 'poop': {
      g.fillColor = C.poop;
      polygon(g, o.outline, o.x, o.y, S);
      g.fill();
      g.fillColor = C.poopInner;
      polygon(g, o.inner, o.x, o.y, S);
      g.fill();
      break;
    }
    case 'oil': {
      g.fillColor = C.oil;
      polygon(g, o.outline, o.x, o.y, S);
      g.fill();
      if (o.softened) {
        g.fillColor = C.oilSheen;
        rotatedEllipse(g, o.x, o.y, o.r * 0.5, o.r * 0.3, 0.4, S);
        g.fill();
      }
      break;
    }
    case 'ladybug': {
      const lift = o.z;
      const r = o.r * (1 + lift / 60);
      g.fillColor = C.bug;
      g.circle(o.x * S, -(o.y - lift * 0.5) * S, r * S);
      g.fill();
      g.fillColor = C.ink;
      g.circle(o.x * S, -(o.y - lift * 0.5 - r * 0.7) * S, r * 0.45 * S);
      g.fill();
      break;
    }
    case 'treasure': {
      if (!o.revealed) break;
      const pop = Math.min(1, o.revealT / 0.25);
      const r = o.r * (0.6 + 0.4 * pop);
      g.fillColor = o.id === 'coin' ? C.coin : C.item;
      g.strokeColor = o.id === 'coin' ? C.coinEdge : C.ink;
      g.lineWidth = 2 * S;
      g.circle(o.x * S, -o.y * S, r * S);
      g.fill();
      g.stroke();
      break;
    }
  }
}
