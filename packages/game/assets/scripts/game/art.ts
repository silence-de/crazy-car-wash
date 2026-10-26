// Loads the art baked from the web prototype (packages/tools/bake-art.mjs) and the effects that draw it.
import { Asset, EffectAsset, JsonAsset, Material, resources, SpriteFrame } from 'cc';

export interface CarArtInfo {
  /** Canvas size in car units (the body plus padding), and in pixels. */
  cw: number;
  ch: number;
  w: number;
  h: number;
  /** Driver seat [x, y, radius] in car units. */
  driver: [number, number, number] | null;
  open: boolean;
  rider: boolean;
}

export interface ArtManifest {
  /** Pixels per car unit. */
  scale: number;
  headR: number;
  headSize: number;
  cars: Record<string, CarArtInfo>;
  heads: Record<string, { color: string; glass: string; open: string }[]>;
}

export interface CarArt extends CarArtInfo {
  body: SpriteFrame;
  detail: SpriteFrame;
}

function load<T extends Asset>(path: string, type: new () => T): Promise<T> {
  return new Promise((resolve, reject) => {
    resources.load(path, type, (err: Error | null, asset: T) => (err ? reject(err) : resolve(asset)));
  });
}

export class Art {
  private readonly cars = new Map<string, Promise<CarArt>>();
  private readonly frames = new Map<string, Promise<SpriteFrame>>();

  private constructor(
    readonly manifest: ArtManifest,
    readonly bodyMaterial: Material,
    readonly dirtEffect: EffectAsset,
  ) {}

  static async load(): Promise<Art> {
    const [json, body, dirt] = await Promise.all([load('art/manifest', JsonAsset), load('effects/car-body', EffectAsset), load('effects/dirt', EffectAsset)]);
    const bodyMaterial = new Material();
    bodyMaterial.initialize({ effectAsset: body });
    return new Art(json.json as ArtManifest, bodyMaterial, dirt);
  }

  frame(path: string): Promise<SpriteFrame> {
    let p = this.frames.get(path);
    if (!p) {
      p = load(`art/${path}/spriteFrame`, SpriteFrame);
      this.frames.set(path, p);
    }
    return p;
  }

  car(id: string): Promise<CarArt> {
    let p = this.cars.get(id);
    if (!p) {
      const info = this.manifest.cars[id];
      p = Promise.all([this.frame(`cars/${id}-body`), this.frame(`cars/${id}-detail`)]).then(([body, detail]) => ({ ...info, body, detail }));
      this.cars.set(id, p);
    }
    return p;
  }

  /** The head for a species and fur colour (the first colour when unknown). */
  head(species: string, color: string, kind: 'glass' | 'open'): Promise<SpriteFrame> | null {
    const list = this.manifest.heads[species];
    if (!list?.length) return null;
    const entry = list.find((h) => h.color.toLowerCase() === color.toLowerCase()) ?? list[0];
    return this.frame(entry[kind]);
  }
}
