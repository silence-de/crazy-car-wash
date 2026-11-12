// Data-driven onboarding for v6. Deliberately a separate, DOM-free module: the later
// prototypes can supply their own step tables and reuse the exact same state machine.
//
// Design rule: a step advances only when the player actually performs the operation. Reading
// four popups and clicking "next" teaches nothing — the HUD number changing after a real
// placement is the lesson. Steps never BLOCK other input; a mismatched action is simply
// ignored, so nobody can get stuck and the automated playtest can still drive the board.
export const TUTORIAL_STORAGE_KEY = 'bubblebay.v6.tutorial';

const S = (title, body, expect, focus = null, after = '') => ({ title, body, expect, focus, after });

export const TUTORIALS = {
  1: [
    S('先看懂这台车', '水从车顶的小喷头流出，只往低处走。淡蓝色格子是水会经过的地方；右上角「预计洗净」现在只有 67%。',
      { type: 'ack' }, { type: 'source' }),
    S('把水聚成一股', '点左上角这个闪黄光的格子，放一片导流槽。它会把散开的水收成一条深蓝色主干，一路送到车尾。',
      { type: 'place', cell: 0, tool: 'guide' }, { type: 'cell', index: 0 },
      '看右上角：预计洗净涨了 —— 一片导流槽就把水送到了原本够不着的地方。'),
    S('另一侧也来一片', '右上角同样放一片。两条主干一起走，车尾两侧的泥才不会被漏掉。',
      { type: 'place', cell: 6, tool: 'guide' }, { type: 'cell', index: 6 },
      '现在水路已经覆盖整台车，绿点标出的泥都会被冲掉。'),
    S('看准了再放水', '不用一边洗一边擦：深蓝是主干、绿点是会洗净、红点是会出事。确认无误，按下面的「放 水」。',
      { type: 'flush' }, { type: 'button', name: 'flush' }),
  ],
  2: [
    S('干泥块是坝', '深褐色带裂纹的格子水进不去，会把路堵死。坝后面的泥只能靠导流槽「绕」进去。',
      { type: 'ack' }, { type: 'cell', index: 9 }),
    S('在坝上方放一片', '点这个高亮的格子放导流槽，先给坝的左侧造一条路。',
      { type: 'place', cell: 2, tool: 'guide' }, { type: 'cell', index: 2 }),
    S('再点它，换方向', '同一个格子连点几下会换箭头方向。把它转成 →（向右），让水横着绕过坝。',
      { type: 'rotate', cell: 2, dir: 'R' }, { type: 'cell', index: 2 },
      '箭头方向变了，深蓝主干也跟着拐弯 —— 这就是这一版的核心决策。'),
    S('另一侧照样来一片', '右边对称的位置放一片，也把箭头转成 ←（向左）。',
      { type: 'place', cell: 4, tool: 'guide' }, { type: 'cell', index: 4 }),
    S('把右边也转过来', '刚放下时箭头默认向下，预计洗净可能反而掉回去 —— 这不是出错，是方向没对。连点这个格子直到箭头朝左，让两股水在坝后汇合。',
      { type: 'rotate', cell: 4, dir: 'L' }, { type: 'cell', index: 4 },
      '两侧的口袋都进水了，看绿点有没有多出来。'),
    S('放水验收', '坝后那几格原本怎么冲都冲不到。现在按「放 水」，看看自己绕出来的水路。',
      { type: 'flush' }, { type: 'button', name: 'flush' }),
  ],
  3: [
    S('油膜不能硬冲', '紫色油膜被清水冲过会抹到下游，越冲越脏 —— 预览里的红点就是在警告这件事。',
      { type: 'ack' }, { type: 'cell', index: 15 }),
    S('换泡沫工具', '先点下面工具栏中间的「泡沫」。泡沫会把油膜软化成普通污渍，水一冲就掉。',
      { type: 'tool', tool: 'foam' }, { type: 'button', name: 'tool-foam' },
      '工具切换了。泡沫只能铺在紫色油格上，铺错格子不会消耗道具。'),
    S('给油格铺泡沫', '点这个高亮的紫色格子，铺一层泡沫。',
      { type: 'place', cell: 15, tool: 'foam' }, { type: 'cell', index: 15 },
      '红点少了、预计洗净涨了：顺序对了，同一股水才不会帮倒忙。'),
    S('剩下的自己判断', '另外两块紫色油膜也铺上泡沫（摆错就用「擦除」退还）。把右上角的预计洗净推到 70% 以上，就说明顺序想对了。',
      { type: 'preview', min: 0.7 }, null,
      '这就是这一关要练的：先看预览，再决定下一片放哪。'),
    S('放水验收', '满意就按「放 水」。油膜没处理干净的话，结算里会写「油膜被抹开」。',
      { type: 'flush' }, { type: 'button', name: 'flush' }),
  ],
};

export function hasTutorial(levelId) { return Boolean(TUTORIALS[levelId]); }

function matches(expect, ev) {
  if (!expect || !ev) return false;
  switch (expect.type) {
    case 'ack': return ev.type === 'ack';
    case 'tool': return ev.type === 'tool' && ev.tool === expect.tool;
    case 'place': return ev.type === 'place' && ev.cell === expect.cell &&
      (!expect.tool || ev.tool === expect.tool);
    case 'rotate': return ev.type === 'rotate' && ev.cell === expect.cell && ev.dir === expect.dir;
    case 'preview': return ev.type === 'preview' && Number(ev.rate) >= expect.min;
    case 'flush': return ev.type === 'flush';
    default: return false;
  }
}

export class Tutorial {
  constructor(levelId, { seen = [], enabled = true } = {}) {
    this.levelId = levelId;
    this.steps = TUTORIALS[levelId] || [];
    const alreadySeen = seen.includes(levelId);
    this.active = enabled && this.steps.length > 0 && !alreadySeen;
    this.step = 0;
    this.feedback = '';
    this.finished = false;
  }

  get current() { return this.active && !this.finished ? this.steps[this.step] : null; }
  get focus() { return this.current?.focus || null; }
  get progress() { return [this.step + 1, this.steps.length]; }

  /** Feed a real player action. Returns { matched, after } so the scene can show the payoff. */
  handle(ev) {
    const s = this.current;
    if (!s || !matches(s.expect, ev)) return { matched: false, after: '' };
    const after = s.after || '';
    this.feedback = after;
    this.step++;
    if (this.step >= this.steps.length) { this.finished = true; this.active = false; }
    return { matched: true, after };
  }

  /** "I read it" steps need an explicit acknowledgement button. */
  ack() { return this.handle({ type: 'ack' }); }
  skip() { this.active = false; this.finished = true; this.feedback = ''; }
  replay() {
    this.active = this.steps.length > 0;
    this.finished = false;
    this.step = 0;
    this.feedback = '';
  }
}
