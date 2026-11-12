// v6 level data. PURE DATA ONLY: zero imports, zero DOM / localStorage / location at module load.
// v6-flow.js is imported by the standalone v6 scene AND by scripts/v6-check.mjs under plain Node,
// so this file must stay Node-safe. Nothing here touches a browser global.
//
// Grid legend (one char per cell, 7 columns x 6 rows):
//   .  clean          m  mud            c  caked mud (a dam, water cannot enter)
//   o  oil (spreads)  i  lost item      g  no-water zone (convertible / open top)
//   S  water source (always top-centre, becomes clean)
//
// The car is a height profile: height(c,r) = COL_HEIGHT[c] - r. Water flows from a cell to
// every LOWER unvisited neighbour, so the roof ridge is a watershed and water fans out.
// A guide tile gathers that fan into ONE directed stream (and may push it uphill), which is
// how a player spends a finite water budget on the cells that actually matter.

export const COLS = 7;
export const ROWS = 6;
export const COL_HEIGHT = [1, 3, 5, 6, 5, 3, 1];
export const SOURCE = [3, 0];

export const DIR_LIST = ['D', 'L', 'R', 'U'];
export const DIR_NAME = { D: '向下', L: '向左', R: '向右', U: '向上' };

const L = (id, name, tip, rows, opts) => ({ id, name, tip, rows, ...opts });

export const LEVELS = [
  L(1, '车顶分水岭', '水从车顶往低处散开。水量有限，散着冲到不了车尾的泥 —— 放一片导流槽，把水聚成一股送下去。', [
    '...S...',
    '..mmm..',
    '..m.m..',
    '.m...m.',
    'm..m..m',
    'm.....m',
  ], { water: 36, budget: 3, par: 2, pass: 0.7 }),

  L(2, '干泥块挡道', '干泥块是坝，水会绕开。坝后的口袋区只能靠导流槽送水进去，先想好从哪一侧绕。', [
    '...S...',
    '..mmm..',
    '..cmc..',
    '.m.c.m.',
    'm..m..m',
    'm.....m',
  ], { water: 28, budget: 3, par: 2, pass: 0.65 }),

  L(3, '油膜别硬冲', '清水冲过油膜会把它抹到下游，越冲越脏。先在油格铺泡沫，或者用导流槽让水绕开。', [
    '...S...',
    '..mmm..',
    '.omomo.',
    '.m.c.m.',
    'm..m..m',
    'm.....m',
  ], { water: 36, budget: 4, par: 3, pass: 0.65 }),

  L(4, '别冲走戒指', '泥里的戒指和敞篷车厢都不能沾水。预览里标黄的就是会被冲到的地方，宁可少洗一格也别碰。', [
    '...S...',
    '..mmm..',
    '..m.m..',
    '.g.m.g.',
    'm..i..m',
    'm.....m',
  ], { water: 28, budget: 4, par: 3, pass: 0.65 }),

  L(5, '黑色展车', '全部规则一起上。预算 5 片 —— 先看清预览，再决定哪几片值得放。', [
    '...S...',
    '..mmm..',
    '.omcmo.',
    '.m.c.m.',
    'g..i..g',
    'm.m.m.m',
  ], { water: 36, budget: 5, par: 4, pass: 0.6 }),
];

export function levelById(id) {
  return LEVELS.find((L) => L.id === Number(id)) || LEVELS[0];
}

export const CELL_LABEL = {
  '.': '干净', m: '泥', c: '干泥块', o: '油膜', i: '失物', g: '禁水区', S: '出水口',
};
