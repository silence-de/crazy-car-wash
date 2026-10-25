// Game data and tuning. Every number here is a first-pass value meant for playtesting.

export const PAL = {
  cream: '#FFF4DD',
  ink: '#23374D',
  foam: '#7DDAF2',
  coral: '#FF8066',
  lemon: '#FFD66B',
  mint: '#86D9AE',
  sky: '#9ED8F5',
  pink: '#F7A8C4',
  lilac: '#B9A7F0',
  gold: '#FFC53D',
  mud: '#7A5634',
};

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
};

// Vehicle roster. Geometry lives in carArt.js; this is the economy side.
export const CARS = {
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
export const CAR_ORDER = Object.keys(CARS);

export const SPECIES = {
  cat: { name: '猫咪', names: ['小橘', '煤球', '奶糖', '咪咪'], colors: ['#F4A259', '#8D8D99', '#454552', '#F2E8DC'] },
  dog: { name: '狗狗', names: ['阿柴', '旺财', '豆豆', '可乐'], colors: ['#E3A35F', '#C98B5A', '#F3E3CC'] },
  bear: { name: '小熊', names: ['棕棕', '嘟嘟', '大福'], colors: ['#A9744F', '#C08A5B'] },
  rabbit: { name: '兔兔', names: ['棉花糖', '跳跳', '团子'], colors: ['#F7F2EC', '#E8D5C4'] },
  panda: { name: '熊猫', names: ['圆圆', '滚滚', '花花'], colors: ['#F7F5F0'] },
  fox: { name: '狐狸', names: ['阿狸', '橙子', '小火'], colors: ['#F08A3C'] },
  penguin: { name: '企鹅', names: ['波波', '冰冰', '丢丢'], colors: ['#2F3A4A'] },
  frog: { name: '青蛙', names: ['呱呱', '阿绿', '蹦蹦'], colors: ['#7BC67E'] },
  pig: { name: '小猪', names: ['噜噜', '胖胖', '粉粉'], colors: ['#F7B6C2'] },
  koala: { name: '考拉', names: ['困困', '桉桉'], colors: ['#A7ADB8'] },
  hamster: { name: '仓鼠', names: ['瓜子', '芝麻', '花生'], colors: ['#F1C27D'] },
  duck: { name: '鸭鸭', names: ['嘎嘎', '小黄'], colors: ['#FFD95A'] },
};
export const SPECIES_ORDER = Object.keys(SPECIES);

export const LINES = {
  arrive: [
    '刚从乡下回来，车都成泥猴了…',
    '下午要去约会，帮我洗得帅一点！',
    '这车三个月没洗了，求救！',
    '能洗出原来的颜色吗？',
    '雨后开了趟山路，惨不忍睹。',
    '听说你们家洗车特别解压？',
    '麻烦啦！明天要见客户。',
    '洗干净点哦，我可是老顾客！',
    '周末带孩子去郊游，结果…',
    '就交给你啦，我去喝杯奶茶。',
  ],
  first: ['第一次来，帮我冲冲泥巴就好~'],
  sticker: ['一晚上被贴满了小广告，气死我了！', '谁在我车上贴的“专业开锁”？！'],
  poop: ['鸟儿们好像特别喜欢我的车…', '停在电线杆下面是我的错。'],
  oil: ['路过工地，蹭了一身油。', '修车铺把机油弄到车上了…'],
  wax: ['顺便打个蜡，要亮到能照镜子！', '要最亮的那种，拜托啦！'],
  rush: ['能快点吗？外卖要凉了！', '赶飞机！拜托拜托！', '十分钟后开会，快快快！'],
  lost: ['我的钥匙好像掉车上了…帮我找找？', '戒指不见了，好像在车缝里…', '发卡掉了，是女儿最喜欢的那个。'],
  ladybug: ['车上住了几只小瓢虫，轻点赶哦。', '有小虫子搭便车。'],
  leaves: ['停在梧桐树下一晚，叶子落满了。'],
  vip: ['金卡会员，照老规矩来。'],
  golden: ['这可是限量款涂装，小心点哦！'],
  done: ['哇！像新车一样！', '太舒服了，下次还来！', '亮得我都不认识了！', '五星好评！必须的！', '闪闪发光！我爱了！', '这也太干净了吧！'],
  doneOk: ['嗯，还不错。', '谢谢，就是有点慢~', '下次快一点哦。'],
  angry: ['等太久啦，下次吧…', '哼，不等了！', '我先走了…'],
};

export const TOOLS = [
  { id: 'water', name: '水枪', unlock: 1, hint: '冲泥巴 · 冲泡沫' },
  { id: 'scraper', name: '刮刀', unlock: 2, hint: '撕小广告 · 刮干泥块' },
  { id: 'foam', name: '泡沫', unlock: 3, hint: '软化鸟屎和油污' },
  { id: 'polisher', name: '抛光', unlock: 5, hint: '打蜡，让车漆发亮' },
];

export const UPGRADES = [
  { id: 'nozzle', tab: 'tool', icon: 'water', name: '扩口喷嘴', max: 8, base: 45, growth: 1.68, unlock: 1, desc: (l) => `水柱更粗：范围 +${Math.round(l * 8)}%` },
  { id: 'pump', tab: 'tool', icon: 'water', name: '增压水泵', max: 8, base: 60, growth: 1.7, unlock: 1, desc: (l) => `冲洗力度 +${Math.round(l * 12)}%` },
  { id: 'blade', tab: 'tool', icon: 'scraper', name: '锋利刀片', max: 5, base: 90, growth: 1.8, unlock: 2, desc: (l) => `撕广告、刮泥块 +${l * 30}%` },
  { id: 'rush', tab: 'tool', icon: 'rush', name: '超压引擎', max: 5, base: 120, growth: 1.8, unlock: 2, desc: (l) => `超压 +${l} 秒，充能 +${l * 10}%` },
  { id: 'foamer', tab: 'tool', icon: 'foam', name: '大容量泡沫罐', max: 5, base: 110, growth: 1.8, unlock: 3, desc: (l) => `泡沫范围与速度 +${l * 15}%` },
  { id: 'motor', tab: 'tool', icon: 'polisher', name: '高速抛光电机', max: 5, base: 160, growth: 1.8, unlock: 5, desc: (l) => `抛光速度 +${l * 25}%` },
  { id: 'sofa', tab: 'shop', icon: 'sofa', name: '候车沙发', max: 5, base: 100, growth: 1.9, unlock: 2, desc: (l) => `排队顾客耐心 +${l * 20}%` },
  { id: 'coffee', tab: 'shop', icon: 'coffee', name: '咖啡角', max: 5, base: 150, growth: 1.9, unlock: 3, desc: (l) => `小费 +${l * 15}%` },
  { id: 'neon', tab: 'shop', icon: 'neon', name: '霓虹招牌', max: 5, base: 260, growth: 1.95, unlock: 4, desc: (l) => `车费 +${l * 10}%` },
  { id: 'apprentice', tab: 'shop', icon: 'duck', name: '鸭鸭学徒', max: 5, base: 300, growth: 2, unlock: 4, desc: (l) => (l ? `离线每小时赚 ¥${apprenticeRate(l)} · 帮你预冲其他工位 +${l * 40}%` : '离线时帮你洗车赚钱') },
  { id: 'bay2', tab: 'shop', icon: 'bay', name: '第二工位', max: 1, base: 480, growth: 1, unlock: 4, desc: () => '同时停两辆车；你没在洗的那辆，喷头会自动预冲洗' },
  { id: 'bay3', tab: 'shop', icon: 'bay', name: '第三工位', max: 1, base: 2200, growth: 1, unlock: 8, desc: () => '三个工位轮流洗，高峰期不再手忙脚乱' },
];

// One-shot helpers. Earned from level-ups, challenge days, daily chests, treasure, or a rewarded ad.
export const PROPS = [
  { id: 'time', name: '加时卡', desc: '营业时间 +30 秒' },
  { id: 'bomb', name: '泡泡炸弹', desc: '当前这辆车瞬间洗掉一大半' },
  { id: 'rush', name: '超压瓶', desc: '立刻进入 8 秒超压' },
  { id: 'calm', name: '安抚咖啡', desc: '排队客人的耐心全部回满' },
];
export const LEVEL_GIFTS = {
  2: { time: 1, bomb: 2, rush: 1, calm: 1 },
  4: { bomb: 1, time: 1 },
  6: { rush: 1, calm: 1, time: 1 },
  8: { bomb: 2, time: 1 },
  10: { time: 2, rush: 1 },
};

// Every fifth day is a harder showcase day: the main choke point before the next stretch.
export const CHALLENGES = [
  { id: 'mudrace', name: '泥巴越野赛', icon: '🏁', desc: '来的全是泥猴子：泥巴更厚、干泥块更多', goalMul: 1.3, mods: { mud: 1.45, caked: 2 }, cars: ['suv', 'pickup', 'tractor', 'mini', 'scooter'], reward: { coins: 300, props: { bomb: 1, time: 1 } } },
  { id: 'vipday', name: 'VIP 车队', icon: '👑', desc: '金卡客人扎堆，出手大方但没耐心', goalMul: 2.0, mods: { vip: 0.4, tip: 1.2, patience: 0.8 }, reward: { coins: 600, props: { rush: 1, calm: 1, time: 1 } } },
  { id: 'storm', name: '暴雨夜', icon: '⛈️', desc: '泥巴、落叶满天飞，营业时间更短', goalMul: 1.3, mods: { mud: 1.35, leaves: 3, time: -20 }, reward: { coins: 900, props: { bomb: 2, time: 1 } } },
];

// Day goals track what a decent player earns per second at their shop level (newer cars pay more),
// then tighten a few percent every day, so standing still on upgrades eventually stops you.
// Income per second of opening time each day asks for (before the challenge multiplier).
// Depends on the day only, so a failed day retried after upgrades is strictly easier.
// Tuned against the human-like bot: comfortable until day 4, a squeeze on every challenge day, and from
// day ~8 the margin shrinks so upgrades, a second bay, props or the ad extension start to matter.
export const GOAL = { perSec: [0, 0, 2.7, 2.7, 3.1, 4.3, 6.0, 6.6, 7.3, 8.1, 9.0], growth: 1.09, starMul: [1, 1.3, 1.7] };

export function goalRate(day) {
  const t = GOAL.perSec;
  return day < t.length ? t[day] : t[t.length - 1] * Math.pow(GOAL.growth, day - t.length + 1);
}

// Timed business days with an income goal (day 1 is the untimed tutorial).
export function dayPlan(day) {
  if (day <= 1) return { timed: false, time: 0, goal: 0, stars: [0, 0, 0], challenge: null };
  const challenge = day % 5 === 0 ? CHALLENGES[(day / 5 - 1) % CHALLENGES.length] : null;
  const time = Math.min(200, 110 + (day - 2) * 10) + (challenge?.mods.time || 0);
  const raw = time * goalRate(day) * (challenge ? challenge.goalMul : 1);
  const r10 = (v) => Math.round(v / 10) * 10;
  const goal = r10(raw);
  return { timed: true, time, goal, stars: GOAL.starMul.map((m) => r10(raw * m)), challenge };
}

export function arrivalGap(day, bays) {
  return Math.max(6, 13 - 0.5 * (day - 2)) / (1 + 0.35 * (bays - 1));
}

export function apprenticeRate(level) {
  return [0, 60, 110, 180, 270, 400][level] || 0;
}

export function upgradeCost(u, level) {
  return Math.round((u.base * Math.pow(u.growth, level)) / 5) * 5;
}

// XP needed to reach each level (index = level).
export const LEVEL_XP = [0, 0, 50, 200, 400, 650, 950, 1300, 1700, 2150, 2650, 3200, 3800, 4450];
export function xpForLevel(level) {
  if (level < LEVEL_XP.length) return LEVEL_XP[level];
  return LEVEL_XP[LEVEL_XP.length - 1] + (level - LEVEL_XP.length + 1) * 650;
}

export const LEVEL_UNLOCKS = {
  2: { tools: ['scraper'], cars: ['pickup'], dirt: ['sticker', 'caked'] },
  3: { tools: ['foam'], cars: ['suv', 'scooter'], dirt: ['poop', 'ladybug'] },
  4: { cars: ['van', 'icecream'], dirt: ['oil'], features: ['requests'] },
  5: { tools: ['polisher'], cars: ['convertible'], dirt: ['dull'], features: ['lost'] },
  6: { cars: ['bus'] },
  7: { cars: ['vintage'], features: ['golden'] },
  8: { cars: ['firetruck'] },
  9: { cars: ['limo'], features: ['vip'] },
  10: { cars: ['tractor'] },
};

export const DIRT_INFO = {
  mud: { name: '泥巴', tool: 'water' },
  leaf: { name: '落叶', tool: 'any' },
  sticker: { name: '小广告', tool: 'scraper' },
  caked: { name: '干泥块', tool: 'scraper' },
  poop: { name: '鸟屎', tool: 'foam' },
  oil: { name: '油污', tool: 'foam' },
  ladybug: { name: '小瓢虫', tool: 'any' },
  dull: { name: '氧化车漆', tool: 'polisher' },
};

export const FEATURE_NAMES = {
  requests: '顾客特殊要求',
  lost: '失物招领',
  golden: '稀有金色涂装',
  vip: '金卡 VIP 顾客',
};

export const EVENTS = [
  { id: 'sunny', name: '晴天', icon: '☀️', desc: '适合营业的好天气', mods: {} },
  { id: 'rain', name: '雨后', icon: '🌧️', desc: '泥巴更多 · 小费 +20%', mods: { mud: 1.3, tip: 1.2 } },
  { id: 'autumn', name: '落叶季', icon: '🍂', desc: '落叶特别多', mods: { leaves: 2.6 } },
  { id: 'birds', name: '鸟群过境', icon: '🐦', desc: '鸟屎翻倍 · 车费 +10%', mods: { poop: 2.2, price: 1.1 }, needs: 'poop' },
  { id: 'flyers', name: '小广告突袭', icon: '📄', desc: '小广告翻倍 · 车费 +10%', mods: { sticker: 2.2, price: 1.1 }, needs: 'sticker' },
  { id: 'weekend', name: '周末', icon: '🎉', desc: '顾客 +2 · 大家都有点急', mods: { customers: 2, patience: 0.85 } },
  { id: 'influencer', name: '网红打卡日', icon: '📸', desc: '稀有车更多 · 小费 +30%', mods: { golden: 4, tip: 1.3 }, needs: 'golden' },
];

export const TREASURES = [
  { id: 'key', name: '车钥匙', kind: 'lost', reward: 60, emoji: '🔑' },
  { id: 'ring', name: '钻戒', kind: 'lost', reward: 120, emoji: '💍' },
  { id: 'clip', name: '小熊发卡', kind: 'lost', reward: 45, emoji: '🎀' },
  { id: 'duck', name: '橡皮小鸭', kind: 'collect', emoji: '🐤' },
  { id: 'clover', name: '四叶草', kind: 'collect', emoji: '🍀' },
  { id: 'shell', name: '海边贝壳', kind: 'collect', emoji: '🐚' },
  { id: 'marble', name: '彩色弹珠', kind: 'collect', emoji: '🔮' },
  { id: 'feather', name: '彩色羽毛', kind: 'collect', emoji: '🪶' },
  { id: 'oldcoin', name: '古铜钱', kind: 'collect', emoji: '🪙' },
  { id: 'ticket', name: '电影票根', kind: 'collect', emoji: '🎟️' },
  { id: 'dice', name: '幸运骰子', kind: 'collect', emoji: '🎲' },
  { id: 'gem', name: '小宝石', kind: 'collect', emoji: '💎' },
];

export const TASK_POOL = [
  { id: 'cars', stat: 'cars', text: (n) => `洗完 ${n} 辆车`, ns: [6, 8, 10] },
  { id: 'perfect', stat: 'perfect', text: (n) => `获得 ${n} 次三星好评`, ns: [3, 5, 6] },
  { id: 'treasure', stat: 'treasures', text: (n) => `发现 ${n} 个宝物`, ns: [2, 3, 4] },
  { id: 'rush', stat: 'rush', text: (n) => `触发 ${n} 次超压`, ns: [2, 3, 4] },
  { id: 'leaves', stat: 'leaves', text: (n) => `清走 ${n} 片落叶`, ns: [15, 25, 35] },
  { id: 'stickers', stat: 'stickers', text: (n) => `撕掉 ${n} 张小广告`, ns: [8, 12, 16], needs: 'sticker' },
  { id: 'poops', stat: 'poops', text: (n) => `清理 ${n} 坨鸟屎`, ns: [6, 9, 12], needs: 'poop' },
  { id: 'waxed', stat: 'waxed', text: (n) => `完成 ${n} 次打蜡抛光`, ns: [2, 3, 4], needs: 'dull' },
  { id: 'combo', stat: 'combo', text: (n) => `单日达成 ${n} 连击`, ns: [3, 4, 5], max: true },
];

export const TUNING = {
  waterRadius: 24, // CSS px
  waterRate: 3.1, // amount per second at the brush centre
  foamRadius: 30,
  foamRate: 3.4,
  scraperRadius: 18,
  polishRadius: 30,
  polishRate: 1.9,
  rushTime: 6,
  rushBoost: { radius: 1.45, rate: 2.2 },
  queuePatience: 55,
  arrivalGap: [20, 13], // seconds between arrivals on day 1 → late days
  partDone: 0.93,
  queueMax: 4,
  cleanCoins: 0.35, // share of the car price that pops out of the dirt while you wash
  helperBase: 0.16, // unattended bays pre-rinse at this share of the base water rate
  helperPerApprentice: 0.06,
  timeAd: 30,
};

export function customersForDay(day) {
  const table = [0, 3, 4, 4, 5, 5, 6, 6, 6, 7, 7];
  return day < table.length ? table[day] : Math.min(9, 7 + Math.floor((day - 10) / 4));
}
