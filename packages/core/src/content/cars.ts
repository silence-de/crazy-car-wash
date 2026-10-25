// Vehicle roster and paint colours. Geometry is baked separately (tools/bake); this is the economy side.

export const PAINTS = {
  coral: '#FF7F66',
  lemon: '#FFD35C',
  mint: '#6ED3A3',
  sky: '#67C2EE',
  pink: '#F49AC0',
  lilac: '#A894EE',
  white: '#F5F2EA',
  cherry: '#E9505E',
  navy: '#3F5D8C',
  orange: '#FF9F45',
  teal: '#2FB4A6',
  black: '#3B404C',
  cream: '#F3E2C2',
  green: '#5DBB63',
  red: '#E5484D',
  bus: '#FFC53D',
} as const;
export type PaintId = keyof typeof PAINTS;

/** Paint used for every golden (rare) car. */
export const GOLDEN_PAINT = '#FFD54A';

export type CarId =
  | 'mini'
  | 'sedan'
  | 'taxi'
  | 'pickup'
  | 'scooter'
  | 'suv'
  | 'van'
  | 'icecream'
  | 'convertible'
  | 'bus'
  | 'vintage'
  | 'firetruck'
  | 'limo'
  | 'tractor';

export interface CarDef {
  name: string;
  /** Base fare before shop and level multipliers. */
  price: number;
  /** Shop level that unlocks this car. */
  unlock: number;
  /** Mud amount multiplier. */
  mud: number;
  paints: readonly PaintId[];
}

export const CARS: Readonly<Record<CarId, CarDef>> = {
  mini: { name: '圆滚滚', price: 22, unlock: 1, mud: 0.9, paints: ['coral', 'mint', 'sky', 'lemon', 'pink', 'lilac'] },
  sedan: { name: '小轿车', price: 28, unlock: 1, mud: 1, paints: ['cherry', 'navy', 'white', 'sky', 'teal', 'black', 'orange'] },
  taxi: { name: '的士', price: 30, unlock: 1, mud: 1, paints: ['lemon'] },
  pickup: { name: '农场皮卡', price: 40, unlock: 2, mud: 1.25, paints: ['red', 'teal', 'navy', 'orange', 'cream'] },
  scooter: { name: '外卖小电驴', price: 18, unlock: 3, mud: 0.8, paints: ['sky', 'lemon', 'mint'] },
  suv: { name: '越野吉普', price: 46, unlock: 3, mud: 1.2, paints: ['green', 'cream', 'black', 'orange', 'navy'] },
  van: { name: '面包车', price: 52, unlock: 4, mud: 1, paints: ['white', 'sky', 'mint', 'lemon', 'coral'] },
  icecream: { name: '冰淇淋车', price: 64, unlock: 4, mud: 0.95, paints: ['pink', 'mint', 'sky'] },
  convertible: { name: '敞篷跑车', price: 78, unlock: 5, mud: 0.9, paints: ['red', 'lemon', 'sky', 'lilac', 'black'] },
  bus: { name: '校车', price: 110, unlock: 6, mud: 1.05, paints: ['bus'] },
  vintage: { name: '老爷车', price: 125, unlock: 7, mud: 1, paints: ['cream', 'teal', 'cherry', 'navy'] },
  firetruck: { name: '消防车', price: 150, unlock: 8, mud: 1.1, paints: ['red'] },
  limo: { name: '加长礼宾车', price: 175, unlock: 9, mud: 0.95, paints: ['black', 'white'] },
  tractor: { name: '拖拉机', price: 120, unlock: 10, mud: 1.55, paints: ['green', 'red'] },
};

export const CAR_ORDER = Object.keys(CARS) as CarId[];
