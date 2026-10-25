// Animal customers and what they say.

export type SpeciesId =
  | 'cat'
  | 'dog'
  | 'bear'
  | 'rabbit'
  | 'panda'
  | 'fox'
  | 'penguin'
  | 'frog'
  | 'pig'
  | 'koala'
  | 'hamster'
  | 'duck';

export interface SpeciesDef {
  name: string;
  names: readonly string[];
  colors: readonly string[];
}

export const SPECIES: Readonly<Record<SpeciesId, SpeciesDef>> = {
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

export const SPECIES_ORDER = Object.keys(SPECIES) as SpeciesId[];

export type LineKey =
  | 'arrive'
  | 'first'
  | 'sticker'
  | 'poop'
  | 'oil'
  | 'wax'
  | 'rush'
  | 'lost'
  | 'ladybug'
  | 'leaves'
  | 'vip'
  | 'golden'
  | 'done'
  | 'doneOk'
  | 'angry';

export const LINES: Readonly<Record<LineKey, readonly string[]>> = {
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

/** What a returning customer says on their third visit or later. */
export const LINE_REGULAR = '又来啦！老规矩，洗亮一点~';

export type RequestId = 'rush' | 'wax' | 'lost' | 'vip';

export const REQUEST_LABELS: Readonly<Record<RequestId, string>> = {
  rush: '⏱ 赶时间',
  wax: '✨ 打蜡',
  lost: '🔍 找失物',
  vip: '👑 VIP',
};
