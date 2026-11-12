// Pure chapter data and progression. No browser globals: also used by the verification script.
export const NEIGHBORS = {
  orange: { name: '阿橘', role: '街角花店', species: 'cat', color: '#F4A259', note: '第一位愿意把车交给你的人。' },
  chi: { name: '阿驰', role: '社区外卖员', species: 'dog', color: '#E3A35F', note: '总在赶路，也总会回来打个招呼。' },
  chen: { name: '老陈', role: '老放映员', species: 'bear', color: '#A9744F', note: '他的旧车里，藏着街坊的旧时光。' },
  man: { name: '小满', role: '社区老师', species: 'rabbit', color: '#F7F2EC', note: '想把大家平平安安送到放映夜。' },
};

export const EQUIPMENT = [
  { id: 'standard', name: '标准喷头', icon: '💦', desc: '范围与力度均衡', radius: 1, power: 1, needs: null },
  { id: 'fan', name: '扇形喷头', icon: '🌦', desc: '范围 +20% · 力度 −10%', radius: 1.2, power: .9, needs: 'flowers' },
  { id: 'focus', name: '集束喷头', icon: '🔎', desc: '力度 +30% · 范围 −10%', radius: .9, power: 1.3, needs: 'ticket' },
];

const car = (id, owner, type, line, mud, extra = {}) => ({ id, owner, type, line, plan: { mud, leaves: 0, caked: 0, stickers: 0, poop: 0, oil: 0, ladybugs: 0, dull: false, treasures: [], ...extra } });
export const CONTRACTS = [
  {
    id: 'opening', kind: 'main', number: 1, title: '街角第一天', subtitle: '先让街坊记住你的名字', icon: '☀', needs: [],
    speaker: 'orange', intro: '招牌还没挂稳呢？没关系，我先来试试。阿驰和老陈也说要顺路过来。',
    focus: '从轻泥到落叶、干泥，认识三位邻居。按住车身拖动；顽固污渍会自动换工具。',
    reward: '修好店铺招牌 · 开启街坊委托', next: '小满老师听说你开张了，想请你帮个忙。',
    outcome: '“下次有街坊问去哪洗车，我就指你这块招牌。”阿橘帮你把招牌扶正了。',
    cars: [car('orange-mini', 'orange', 'mini', '我先来试试，冲干净这层泥就好。', .5), car('chi-scooter', 'chi', 'scooter', '送完这一单，正好来认认门！', .55, { leaves: 2 }), car('chen-pickup', 'chen', 'pickup', '老伙计跑了趟郊外，轮边结了些干泥。', .7, { caked: 2, leaves: 2 })],
  },
  {
    id: 'deliveries', kind: 'main', number: 2, title: '街坊的顺路托付', subtitle: '小店第一次被大家一起想起', icon: '📮', needs: ['opening'],
    speaker: 'man', intro: '我得把放映布送去广场。老陈也要来洗车，阿驰送餐路过时，能不能让他先走？',
    focus: '洗净三辆车。后两辆同时到店，点排队头像可指定下一辆；接车顺序由你安排。',
    wish: '先帮阿驰：小满之后先洗阿驰，再洗老陈。',
    reward: '挂上预约板 · 老陈的新委托', next: '周末放映夜快到了，大家想把车洗亮再一起出发。',
    outcome: '小满在新挂的预约板上写下了第一行：“周末，街坊放映夜。”',
    cars: [car('man-van', 'man', 'van', '放映布已经装好了，帮我清掉广告和油污吧。', .7, { stickers: 2, oil: 1 }), car('chen-wait', 'chen', 'pickup', '我不急，让赶路的孩子先走就好。', .7, { leaves: 3, caked: 1 }), car('chi-delivery', 'chi', 'scooter', '这趟还得送餐，能让我先出发吗？', .65, { poop: 1, leaves: 2 })],
  },
  {
    id: 'filmnight', kind: 'main', number: 3, title: '放映夜出发', subtitle: '今晚，街坊会在广场见面', icon: '🎬', needs: ['deliveries'],
    speaker: 'chen', intro: '放映机已经调好了。阿橘准备了花，小满来接大家。我这辆老车，也该亮亮堂堂出门了。',
    focus: '先洗花店车，再照顾老陈的旧车，最后分段洗净社区接驳车。旧车泥净后会自动切换抛光。',
    reward: '点亮街坊彩旗 · 第一章完成', next: '回店看看大家的感谢信，也可以补做还没接下的街坊心愿。',
    outcome: '接驳车缓缓开走，车窗里有人朝你挥手。今晚的银幕前，街坊给你留了一个位置。',
    cars: [car('orange-party', 'orange', 'icecream', '把车洗亮，我就把花送到广场。', .7, { leaves: 4, poop: 1 }), car('chen-vintage', 'chen', 'vintage', '这车陪我放过好多场电影。今天再一起出发。', .75, { stickers: 2, dull: true }), car('man-bus', 'man', 'bus', '大家都等着上车呢。车太长了，咱们一段一段来。', .8, { caked: 3, oil: 1, leaves: 3 })],
  },
  {
    id: 'flowers', kind: 'side', title: '雨后的花店', subtitle: '阿橘想给门前添点颜色', icon: '🌼', needs: ['opening'],
    speaker: 'orange', intro: '运花回来，车上粘满了叶子和泥。我带了两盆花，还有一个闲置的扇形喷头，想送给你。',
    focus: '洗净花店货车上的落叶和干泥。完成后可选择更宽、力度稍轻的扇形喷头。',
    reward: '门前花盆 · 扇形喷头', next: '下次委托前，可在店里换上扇形喷头试试。',
    outcome: '阿橘把花摆在门边：“街坊从路口一眼就能认出你家了。”',
    cars: [car('orange-flowers', 'orange', 'van', '先把叶子带走，再照顾轮边的干泥。', .9, { leaves: 7, caked: 3 })],
  },
  {
    id: 'ticket', kind: 'side', title: '老陈的旧票根', subtitle: '一张没有舍得扔的电影票', icon: '🎟', needs: ['deliveries'],
    speaker: 'chen', intro: '我记得有张老票根夹在车上，后来被泥盖住了。洗的时候帮我找找？找到后，再给这老车抛个光。',
    focus: '冲净泥和油污，露出票根，再把旧车抛亮。票根在这辆车上，不需要碰运气。',
    reward: '收藏电影票根 · 集束喷头', next: '老陈会在放映夜认出你找回的这张票根。',
    outcome: '“那天是社区第一次露天放电影。”老陈收好票根，把自己珍藏的集束喷头交给你。',
    cars: [car('chen-ticket', 'chen', 'vintage', '泥洗净后留意闪光处，那就是旧票根。', .95, { oil: 2, caked: 2, dull: true, treasures: [{ id: 'ticket' }] })],
  },
];

export const contractById = id => CONTRACTS.find(c => c.id === id);
export function communityState(save) {
  if (!save.community) save.community = { completed: {}, wishes: {}, equipment: 'standard', visits: {}, receipts: {}, ticket: false };
  return save.community;
}
export function available(c, state) { return c.needs.every(id => !!state.completed[id]); }
export function nextMain(state) { return CONTRACTS.find(c => c.kind === 'main' && !state.completed[c.id]) || null; }
export function unlockedEquipment(state) { return EQUIPMENT.filter(e => !e.needs || state.completed[e.needs]); }
export function selectedEquipment(state) { return unlockedEquipment(state).find(e => e.id === state.equipment) || EQUIPMENT[0]; }
export function wishMet(id, order) { return id === 'deliveries' && order.indexOf('chi-delivery') >= 0 && order.indexOf('chi-delivery') < order.indexOf('chen-wait'); }

/** Idempotent chapter reward. Wallet and XP come from actual washing, not this function. */
export function finishContract(state, id, { order = [], found = [], income = 0 } = {}) {
  const c = contractById(id);
  if (!c || !available(c, state) || order.length !== c.cars.length || c.cars.some(v => !order.includes(v.id))) return null;
  if (id === 'ticket' && !found.includes('ticket')) return null;
  const first = !state.completed[id];
  const wish = wishMet(id, order);
  state.completed[id] = true;
  if (wish) state.wishes[id] = true;
  if (id === 'ticket' && found.includes('ticket')) state.ticket = true;
  if (id === 'filmnight' && first) state.filmWithTicket = !!state.ticket;
  if (first) for (const v of c.cars) state.visits[v.owner] = (state.visits[v.owner] || 0) + 1;
  state.receipts[id] = { income: Math.floor(income), wish: !!state.wishes[id] };
  return { first, wish, ticket: state.ticket, next: nextMain(state)?.id || null };
}
