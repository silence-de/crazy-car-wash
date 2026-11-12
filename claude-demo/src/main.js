import './style.css';
import { EVENTS, LEVEL_UNLOCKS, LEVEL_GIFTS, PROPS, CARS, TOOLS, UPGRADES, PAINTS, DIRT_INFO, FEATURE_NAMES, apprenticeRate, dayPlan } from './config.js';
import {
  store,
  ensureDaily,
  offlineEarnings,
  claimableTasks,
  affordableUpgrades,
  upgradeInfo,
  xpProgress,
  addCoins,
  addXP,
  upg,
  dirtUnlocked,
  featureUnlocked,
  toolStats,
  taskState,
  addProps,
  adsLeft,
  noteAd,
  playVersion,
  isRogueVersion,
  isTunedVersion,
} from './save.js';
import { UI, ICON, TOOL_ICON, carThumb, resultsHTML, levelUpHTML, upgradesHTML, albumHTML, tasksHTML, settingsHTML, offlineHTML, dayIntroHTML, pauseHTML, confirmHTML, adHTML, shareHTML, timeUpHTML, failHTML, propGiftHTML, propText, perkPickHTML, runIntroHTML, runResultHTML, levelSelectHTML, levelResultHTML } from './ui.js';
import { rogueMeta, PERKS } from './rogue.js';
import { startLevel as v5StartLevel, progressSummary } from './v5.js';
import { V6Scene } from './v6.js';
import { Community } from './community.js';
import { ExpandingStaffRogue as StaffRogue } from './staff-expansion.js';
import { sound } from './audio.js';
import { Particles, Floaters, CoinFlyers, CoinBurst, rainbow } from './particles.js';
import { WashScene } from './wash.js';
import { drawHome } from './home.js';
import { warmNoise } from './dirt.js';
import { Rng, hashStr, fmtMoney, TAU } from './util.js';

const stage = document.getElementById('stage');
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const ui = new UI(stage);

const params = new URLSearchParams(location.search);
const game = {
  speed: params.has('debug') ? Number(params.get('speed') || 1) : 1,
  W: 390,
  H: 844,
  dpr: 1,
  t: 0,
  ui,
  particles: new Particles(),
  floaters: new Floaters(),
  flyers: new CoinFlyers(),
  burst: new CoinBurst(),
  screen: 'home',
  shakeT: 0,
  shakeDur: 1,
  shakeAmp: 0,
  flashA: 0,
  calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
  shake(amp, dur) {
    if (this.calm || amp < this.shakeAmp * (this.shakeT / this.shakeDur)) return;
    this.shakeAmp = amp;
    this.shakeT = this.shakeDur = dur;
  },
  flash(a) {
    if (!this.calm) this.flashA = Math.max(this.flashA, a);
  },
  displayCoins: 0,
  act: {},
  vibrate(p) {
    if (!store.s.settings.vibrate || !navigator.vibrate) return;
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    try {
      navigator.vibrate(p);
    } catch {
      /* not supported */
    }
  },
  coinArrive(v) {
    this.displayCoins = Math.min(store.s.coins, this.displayCoins + v);
    ui.setCoins(Math.round(this.displayCoins));
    ui.bumpCoins();
    sound.coinChain();
  },
  refreshLevel() {
    ui.setLevel();
  },
  onDayEnd: (sum) => onDayEnd(sum),
  onTimeUp: (info) => onTimeUp(info),
  onPerkOffer: (offer, onPick) => offerPerks(offer, onPick),
  onRunEnd: (r) => onRunEnd(r),
  onLevelEnd: (r) => onLevelEnd(r),
  onV6Exit: () => goHome(),
};
const wash = new WashScene(game);
game.wash = wash;
// v6 owns its own scene; it never mutates WashScene, so v1-v5 and the parity tests stay intact.
const v6 = new V6Scene(game, stage);
game.v6 = v6;

store.load();
if (!store.s.seed) store.s.seed = (Math.random() * 1e9) | 0;
// ?v=1 ... ?v=8 picks the way to play, so each version has its own link and its own save for comparing them
// (?control=drag / ?control=nozzle from the first comparison links still work)
if (['1', '2', '3', '4', '5', '6', '7', '8', '9'].includes(params.get('v'))) store.s.settings.version = `v${params.get('v')}`;
else if (params.has('control')) store.s.settings.version = params.get('control') === 'drag' ? 'v1' : 'v2';
sound.setSfx(store.s.settings.sfx);
sound.setMusic(store.s.settings.music);
game.displayCoins = store.s.coins;
ensureDaily();
const community = new Community(game, wash, stage, { home: goHome, resize });
game.community = community;
const staffRogue = new StaffRogue(game, stage);
game.staffRogue = staffRogue;

// ---------------------------------------------------------------- sizing

function resize() {
  const r = stage.getBoundingClientRect();
  game.W = Math.round(r.width);
  game.H = Math.round(r.height);
  game.dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(game.W * game.dpr);
  canvas.height = Math.round(game.H * game.dpr);
  if (game.screen === 'wash') wash.resize();
  else measureHome();
}
new ResizeObserver(() => resize()).observe(stage);
resize();

// ---------------------------------------------------------------- helpers

function forecast() {
  const s = store.s;
  if (s.forecast && s.forecast.day === s.day) return EVENTS.find((e) => e.id === s.forecast.id) || EVENTS[0];
  let ev = EVENTS[0];
  if (s.day >= 3) {
    const rng = new Rng(hashStr(`ev${s.day}:${s.seed}`));
    if (rng.chance(0.55)) {
      const pool = EVENTS.slice(1).filter((e) => !e.needs || (e.needs === 'golden' ? featureUnlocked('golden') : dirtUnlocked(e.needs)));
      if (pool.length) ev = rng.pick(pool);
    }
  }
  s.forecast = { day: s.day, id: ev.id };
  return ev;
}

function unlockItems(level) {
  const u = LEVEL_UNLOCKS[level] || {};
  const cards = [];
  for (const t of u.tools || []) cards.push({ icon: TOOL_ICON[t], title: `新工具·${TOOLS.find((x) => x.id === t).name}`, sub: TOOLS.find((x) => x.id === t).hint, short: `新工具【${TOOLS.find((x) => x.id === t).name}】` });
  for (const c of u.cars || []) cards.push({ img: carThumb(c, PAINTS[CARS[c].paints[0]]), title: `新车·${CARS[c].name}`, sub: `车费 ¥${CARS[c].price} 起`, short: `新车【${CARS[c].name}】` });
  for (const d of u.dirt || []) cards.push({ icon: ICON.star, title: `新污渍·${DIRT_INFO[d].name}`, sub: '新的清洁方式', short: `新污渍【${DIRT_INFO[d].name}】` });
  for (const f of u.features || []) cards.push({ icon: ICON.gift, title: FEATURE_NAMES[f], sub: '新玩法', short: FEATURE_NAMES[f] });
  for (const up of UPGRADES.filter((x) => x.unlock === level)) cards.push({ icon: ICON.up, title: `可升级·${up.name}`, sub: up.desc(1), short: `升级【${up.name}】`, minor: true });
  return cards;
}

function nextUnlockHTML() {
  const s = store.s;
  const next = s.level + 1;
  const cards = unlockItems(next).filter((c) => !c.minor);
  const xp = xpProgress();
  const left = Math.max(0, xp.need - xp.cur);
  const main = cards[0];
  const icon = main ? (main.img ? `<img src="${main.img}" alt=""/>` : main.icon) : ICON.star;
  const title = cards.length ? `Lv.${next} 解锁：${cards.slice(0, 2).map((c) => c.short).join(' · ')}` : `Lv.${next}：车费再 +4%`;
  return `<div class="nu-ic">${icon}</div><div style="flex:1;min-width:0"><b>${title}</b><small>还差 ${left} 经验 · 洗车和三星好评都会涨经验</small><div class="nu-track"><i style="width:${Math.round(xp.frac * 100)}%"></i></div></div>`;
}

function albumReady() {
  const s = store.s;
  const seen = Object.keys(s.album.cars).length;
  return [5, 10, 14].filter((n) => seen >= n && !s.claimed[`cars${n}`]).length;
}

function refreshHome() {
  const s = store.s;
  const ev = forecast();
  const shopTitle = s.level >= 9 ? '全城最闪亮的洗车铺' : s.level >= 6 ? '人气洗车铺' : s.level >= 3 ? '街角小有名气' : '刚开张的小店';
  const plan = dayPlan(s.day);
  const goalTxt = plan.timed ? ` · 目标 ¥${fmtMoney(plan.goal)}` : '';
  const rogue = isRogueVersion() ? rogueMeta() : null;
  const v5 = playVersion() === 'v5' ? progressSummary() : null;
  const isV6 = playVersion() === 'v6';
  ui.refreshHome({
    shopTitle,
    retry: isV6 ? '开始设计水路' : v5 ? '选择关卡' : rogue ? `开始第 ${rogue.runs + 1} 局` : s.lastFail && s.lastFail.day === s.day ? `再战第 ${s.day} 天` : '',
    forecast: isV6
      ? '💧 水路设计 · 5 关 · 先摆导流槽，再放一次水'
      : v5
      ? `🎯 一笔洗净 · 累计 ${v5.stars} ★ · 30 关可重复挑战`
      : rogue
        ? `🧼 洗车肉鸽 · 最高纪录 ¥${fmtMoney(rogue.best)} · 强化 ${rogue.unlocked.length}/${PERKS.filter((p) => p.tier === 'white' || p.tier === 'blue').length}`
        : plan.challenge
          ? `${plan.challenge.icon} 挑战日：${plan.challenge.name}${goalTxt}`
          : `${ev.icon} 今日预报：${ev.name} · ${ev.desc}${goalTxt}`,
    next: nextUnlockHTML(),
    upgradeBadge: affordableUpgrades(),
    albumBadge: albumReady(),
    taskBadge: claimableTasks(),
  });
  ui.setLevel();
  ui.setCoins(Math.round(game.displayCoins));
  measureHome();
}

function measureHome() {
  const panel = ui.home.querySelector('.home-panel');
  if (!panel || ui.home.classList.contains('hidden')) return;
  game.homeBase = panel.getBoundingClientRect().top - stage.getBoundingClientRect().top - 22;
}

function syncCoins() {
  game.displayCoins = store.s.coins;
  ui.setCoins(store.s.coins);
}

function burstCoins(fromEl, amount) {
  const sr = stage.getBoundingClientRect();
  const r = fromEl ? fromEl.getBoundingClientRect() : { left: sr.left + game.W / 2, top: sr.top + game.H / 2, width: 0, height: 0 };
  const x = r.left + r.width / 2 - sr.left;
  const y = r.top + r.height / 2 - sr.top;
  addCoins(amount);
  const [tx, ty] = ui.coinTarget();
  const n = Math.min(14, 3 + Math.floor(amount / 25));
  for (let i = 0; i < n; i++) game.flyers.add(x + (Math.random() - 0.5) * 40, y + (Math.random() - 0.5) * 20, tx, ty, amount / n, (v) => game.coinArrive(v), i * 0.04);
  sound.coin();
  store.save();
}

function confetti(n = 60) {
  for (let i = 0; i < n; i++) {
    game.particles.spawn({ kind: 'confetti', x: Math.random() * game.W, y: -20 - Math.random() * 80, vx: (Math.random() - 0.5) * 120, vy: Math.random() * 120 + 60, g: 260, size: 6 + Math.random() * 6, color: rainbow(i), life: 2 + Math.random(), drag: 0.6, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 12 });
  }
}

function simulateAd(then) {
  ui.modal(adHTML(), { dismiss: false });
  const token = ui.current;
  sound.click();
  setTimeout(() => {
    // If the ad sheet was dismissed or replaced while "watching", the reward must not be paid.
    if (ui.current !== token) return;
    ui.closeModal(true);
    then();
  }, 1500);
}

// ---------------------------------------------------------------- screens

function goHome() {
  staffRogue.hide();
  game.screen = 'home';
  ui.show('home');
  v6.show(false);
  ui.setV5Mode(false);
  ui.coach(null);
  sound.stopLoops();
  sound.startMusic('home');
  game.flyers.flush();
  syncCoins();
  community.visible(false);
  if (playVersion() === 'v9') {
    ui.show('staff'); staffRogue.show(); return;
  }
  if (playVersion() === 'v8') {
    wash.active = false;
    ui.show('community');
    community.show();
    return;
  }
  refreshHome();
  const tile = ui.home.querySelector('[data-act="upgrades"]');
  const nudge = !store.s.seen.upgradeHint && affordableUpgrades() > 0;
  tile.classList.toggle('nudge', nudge);
  if (nudge) setTimeout(() => ui.toast('赚到钱啦！点【升级】让水枪更给力 💪', 'gold', 3200), 900);
}

// ---------------------------------------------------------------- v4: a run of the car-wash roguelite

function beginRun() {
  game.screen = 'wash';
  ui.show('wash');
  sound.startMusic('shift');
  resize();
  wash.startDay();
  ui.setLevel();
  syncCoins();
  const meta = rogueMeta();
  game.act = {
    runGo: () => {
      sound.click();
      ui.closeModal(true);
      wash.run.offerStart();
    },
  };
  ui.modal(runIntroHTML(meta.runs + 1, meta.best, isTunedVersion()), { dismiss: false });
}

/** Pick one of three; the run waits (the scene does not update while a panel is open). */
function offerPerks(offer, onPick) {
  wash.pointerUp();
  // one pick per panel: a second tap, or a tap on a panel that is still fading out, does nothing
  const ids = offer.cards.map((c) => c.id);
  let picked = false;
  game.act = {
    perk: (id) => {
      if (picked || !ids.includes(id)) return;
      picked = true;
      ui.closeModal(true);
      onPick(id);
    },
  };
  sound.pop();
  ui.modal(perkPickHTML(offer), { dismiss: false, cls: 'perk-modal' });
}

function onRunEnd(r) {
  game.flyers.flush();
  game.burst.flush();
  syncCoins();
  if (r.record) {
    sound.fanfare();
    confetti(60);
  } else sound.grumble();
  game.act = {
    runAgain: () => {
      sound.click();
      ui.closeModal(true);
      beginRun();
    },
    runHome: () => {
      sound.click();
      ui.closeModal(true);
      goHome();
    },
  };
  setTimeout(() => ui.modal(runResultHTML(r), { dismiss: false }), 600);
}

// ---------------------------------------------------------------- v5: level select & results

function openLevelSelect() {
  goHome();
  game.act = {
    level: (id) => {
      sound.click();
      ui.closeModal(true);
      startLevelById(Number(id));
    },
    levelClose: () => {
      sound.click();
      ui.closeModal(true);
      refreshHome();
    },
  };
  ui.modal(levelSelectHTML(progressSummary()), { dismiss: false, cls: 'sheet' });
}

function startLevelById(id) {
  const info = progressSummary().levels[id - 1];
  if (!info || !info.unlocked) {
    sound.nope();
    openLevelSelect();
    return;
  }
  game.screen = 'wash';
  ui.show('wash');
  sound.startMusic('shift');
  resize();
  wash.startDay();
  v5StartLevel(wash, id);
  ui.setLevel();
  syncCoins();
}

function onLevelEnd(r) {
  game.flyers.flush();
  game.burst.flush();
  syncCoins();
  if (r.stars === 3) {
    sound.fanfare();
    confetti(60);
  } else sound.pop();
  game.act = {
    levelReplay: () => {
      sound.click();
      ui.closeModal(true);
      startLevelById(r.id);
    },
    levelNext: () => {
      sound.click();
      const nextId = r.id + 1;
      // Crossing a zone can fail the cumulative-star gate even though the level was cleared.
      // Send the player back to the list (which explains the gate) instead of replaying level 30.
      if (nextId > 30 || !r.nextUnlocked) {
        ui.closeModal(true);
        openLevelSelect();
        return;
      }
      ui.closeModal(true);
      startLevelById(nextId);
    },
    levelSelect: () => {
      sound.click();
      ui.closeModal(true);
      openLevelSelect();
    },
  };
  ui.modal(levelResultHTML(r), { dismiss: false });
}

function beginDay() {
  if (playVersion() === 'v9') { goHome(); return; }
  if (playVersion() === 'v8') { goHome(); return; }
  if (playVersion() === 'v6') {
    game.screen = 'v6';
    ui.show('v6'); // hides BOTH the wash and home layers; v6 draws its own HUD
    ui.coach(null);
    sound.startMusic('shift');
    resize();
    v6.start(1);
    return;
  }
  if (playVersion() === 'v5') {
    openLevelSelect();
    return;
  }
  if (isRogueVersion()) {
    beginRun();
    return;
  }
  const s = store.s;
  const ev = forecast();
  game.screen = 'wash';
  ui.show('wash');
  sound.startMusic('shift');
  resize();
  wash.startDay(ev);
  ui.setLevel();
  syncCoins();
  const firstTime = s.day === 1 && s.stats.cars === 0;
  if (!firstTime) {
    game.act = {};
    const plan = wash.plan;
    let info = '争取三星：洗得越快、越连贯，金币越多！';
    if (plan.timed && !s.seen.timed) info = '从今天开始<b>限时营业</b>：打烊前赚够目标金额就能过关。没赚够也不怕，钱照样存进钱包。';
    else if (plan.challenge) info = '挑战日比平时难，没把握就先升级，或者带上道具。';
    else if (wash.bays.length > 1) info = '点上方的工位按钮切换车辆；你没在洗的那辆，喷头会自动预冲洗。';
    s.seen.timed = s.seen.timed || plan.timed;
    ui.modal(dayIntroHTML(s.day, ev, plan, info), { onClose: () => sound.click() });
  } else {
    ui.banner('开张大吉！', '第 1 天');
  }
}

// Before/after card for sharing the dirtiest car of the day.
function makeShareCard(best) {
  const W = 720;
  const H = 1040;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#9ED8F5');
  g.addColorStop(1, '#FFF4DD');
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  for (let i = 0; i < 26; i++) {
    x.beginPath();
    x.arc(Math.random() * W, Math.random() * H, 6 + Math.random() * 22, 0, TAU);
    x.fillStyle = 'rgba(255,255,255,0.35)';
    x.fill();
  }
  const card = (cx, cy, w, h, r) => {
    x.beginPath();
    x.roundRect ? x.roundRect(cx, cy, w, h, r) : x.rect(cx, cy, w, h);
  };
  card(36, 150, W - 72, 760, 36);
  x.fillStyle = '#FFFDF7';
  x.fill();
  x.lineWidth = 6;
  x.strokeStyle = '#23374D';
  x.stroke();
  x.fillStyle = '#23374D';
  x.textAlign = 'center';
  x.font = '900 46px "PingFang SC","Microsoft YaHei",sans-serif';
  x.fillText('我洗干净了一辆超脏的', W / 2, 78);
  x.fillText(`「${best.golden ? '金色' : ''}${CARS[best.type].name}」！`, W / 2, 132);
  const iw = 280;
  const ih = 484;
  x.drawImage(best.before, 60, 190, iw, ih);
  x.drawImage(best.after, W - 60 - iw, 190, iw, ih);
  x.font = '900 30px "PingFang SC",sans-serif';
  x.fillStyle = '#8B6440';
  x.fillText('洗车前', 60 + iw / 2, 712);
  x.fillStyle = '#2F9E6F';
  x.fillText('洗车后 ✨', W - 60 - iw / 2, 712);
  x.fillStyle = '#23374D';
  x.font = '900 64px sans-serif';
  x.fillText('➜', W / 2, 450);
  x.font = '800 32px "PingFang SC",sans-serif';
  x.fillText(`用时 ${best.t} 秒 · ${'★'.repeat(best.stars)}${'☆'.repeat(3 - best.stars)} · 顾客 ${best.name}`, W / 2, 790);
  x.font = '700 26px "PingFang SC",sans-serif';
  x.fillStyle = 'rgba(35,55,77,0.7)';
  x.fillText('泥巴、小广告、鸟屎……统统洗掉，超解压', W / 2, 850);
  x.fillStyle = '#FFD35C';
  card(110, 940, W - 220, 70, 35);
  x.fill();
  x.lineWidth = 5;
  x.strokeStyle = '#23374D';
  x.stroke();
  x.fillStyle = '#23374D';
  x.font = '900 30px "PingFang SC",sans-serif';
  x.fillText('泡泡车行 · 来比比谁洗得快', W / 2, 986);
  return c.toDataURL('image/png');
}

// Closing time with the goal not yet reached: the main rewarded-ad choke point.
function onTimeUp(info) {
  game.act = {
    tuAd: () => {
      if (info.adUsed || !adsLeft()) return;
      ui.closeModal(true);
      simulateAd(() => {
        noteAd();
        wash.extend(30, true);
      });
    },
    tuProp: () => {
      if (!store.s.props.time) return;
      store.s.props.time--;
      store.save();
      ui.closeModal(true);
      wash.extend(30, false);
      wash.refreshProps();
    },
    tuEnd: () => {
      ui.closeModal(true);
      wash.endDay(false);
    },
  };
  ui.modal(timeUpHTML(info, adsLeft()), { dismiss: false });
}

function onDayEnd(sum) {
  game.flyers.flush();
  game.burst.flush();
  syncCoins();
  if (!sum.passed) {
    sound.grumble();
    game.act = {
      failHome: () => {
        ui.closeModal(true);
        showLevelUps([...sum.levelUps], goHome);
      },
      failRetry: () => {
        ui.closeModal(true);
        showLevelUps([...sum.levelUps], beginDay);
      },
    };
    setTimeout(() => ui.modal(failHTML(sum), { dismiss: false }), 450);
    return;
  }
  if (sum.challenge) {
    addCoins(sum.challenge.reward.coins);
    addProps(sum.challenge.reward.props);
    store.save();
  }
  const best = sum.best ? { ...sum.best, beforeURL: sum.best.before.toDataURL(), afterURL: sum.best.after.toDataURL() } : null;
  const r = { ...sum, best, nextHTML: `<div class="next-unlock">${nextUnlockHTML()}</div>`, adUsed: false };
  sound.fanfare();
  if (sum.lost === 0 && sum.served > 0) confetti(70);
  const after = () => showLevelUps([...sum.levelUps], goHome);
  game.act = {
    claim: () => {
      ui.closeModal(true);
      after();
    },
    share: () => {
      sound.click();
      const url = makeShareCard(sum.best);
      ui.modal(shareHTML(url), { onClose: () => setTimeout(() => ui.modal(resultsHTML(r), { dismiss: false }), 30) });
    },
    claim2: (arg, el) => {
      ui.closeModal(true);
      simulateAd(() => {
        burstCoins(null, sum.total);
        ui.toast(`额外获得 ¥${fmtMoney(sum.total)}！`, 'gold');
        setTimeout(after, 700);
      });
      void el;
    },
  };
  setTimeout(() => ui.modal(resultsHTML(r), { dismiss: false }), 650);
}

function showLevelUps(levels, then) {
  if (!levels.length) return then();
  const lv = levels.shift();
  const cards = unlockItems(lv);
  cards.push({ icon: ICON.coin, title: '车费 +4%', sub: '名气越大，客人越舍得', minor: true });
  sound.levelUp();
  confetti(80);
  game.act = {};
  const gift = LEVEL_GIFTS[lv];
  const next = () => showLevelUps(levels, then);
  ui.modal(levelUpHTML(lv, cards.slice(0, 6)), {
    onClose: () => {
      if (!gift) return next();
      addProps(gift);
      store.save();
      sound.propUse();
      const note = lv === 2 ? '营业时左边的按钮就是道具。用完了可以看广告补一个（演示）。' : '';
      setTimeout(() => ui.modal(propGiftHTML(`Lv.${lv} 升级礼包`, gift, note), { onClose: next }), 60);
    },
  });
}

// ---------------------------------------------------------------- modal handlers

const act = (name) => (arg, el, e) => game.act[name]?.(arg, el, e);
for (const name of ['claim', 'claim2', 'offline1', 'offline2', 'share', 'tuAd', 'tuProp', 'tuEnd', 'failHome', 'failRetry', 'perk', 'runGo', 'runAgain', 'runHome', 'level', 'levelClose', 'levelReplay', 'levelNext', 'levelSelect']) ui.on(name, act(name));
ui.on('levelUndo', () => {
  sound.unlock();
  wash.level?.undo();
});
ui.on('levelWash', () => {
  sound.unlock();
  wash.level?.replay();
});
ui.on('closeModal', () => {
  sound.click();
  ui.closeModal();
});
ui.on('noop', () => sound.nope());
ui.on('start', () => {
  sound.unlock();
  sound.click();
  beginDay();
});
ui.on('tool', (id) => {
  sound.unlock();
  wash.selectTool(id);
});
ui.on('pick', (id) => wash.pick(id));
ui.on('bay', (i) => wash.switchBay(Number(i)));

// Props: use one if owned; otherwise offer a rewarded ad (simulated) that grants one and uses it.
ui.on('prop', (id) => {
  sound.unlock();
  const def = PROPS.find((p) => p.id === id);
  const avail = wash.propAvailable()[id];
  if (!avail) {
    sound.nope();
    const why = { time: '只有限时营业的日子能用', bomb: '等车开进来再用', rush: '超压已经在进行中', calm: '现在没人在排队' };
    ui.toast(`${def.name}：${why[id]}`);
    return;
  }
  if (store.s.props[id] > 0) {
    wash.applyProp(id);
    return;
  }
  if (!adsLeft()) {
    ui.toast('今天的广告次数用完了，明天再来');
    return;
  }
  game.act = {
    propAd: () => {
      ui.closeModal(true);
      simulateAd(() => {
        noteAd();
        addProps({ [id]: 1 });
        wash.applyProp(id);
      });
    },
  };
  ui.modal(`<div class="confirm"><h2>${def.name}用完了</h2><p>${def.desc}。<br/>看一段广告（演示）就送你 1 个，立刻生效。</p><div class="btn-row"><button class="btn ghost" data-act="closeModal">先不用</button><button class="btn primary" data-act="propAd">📺 看广告</button></div></div>`);
});
ui.on('propAd', act('propAd'));
ui.on('pause', () => openPause());
ui.on('settings', () => openSettings());
ui.on('upgrades', () => openUpgrades('tool'));
ui.on('upTab', (tab) => openUpgrades(tab));
ui.on('album', () => openAlbum('cars'));
ui.on('albumTab', (tab) => openAlbum(tab));
ui.on('tasks', () => openTasks());

let upTab = 'tool';
function openUpgrades(tab = upTab) {
  upTab = tab;
  store.s.seen.upgradeHint = true;
  ui.home.querySelector('[data-act="upgrades"]').classList.remove('nudge');
  sound.click();
  game.act = {};
  ui.modal(upgradesHTML(tab, store.s.coins), { cls: 'sheet', onClose: refreshHome });
}
ui.on('buy', (id, el) => {
  const u = UPGRADES.find((x) => x.id === id);
  const st = upgradeInfo(u);
  if (!st.affordable) {
    sound.nope();
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
    ui.toast(`还差 ¥${fmtMoney(st.cost - store.s.coins)}，去洗几辆车吧`);
    return;
  }
  store.s.coins -= st.cost;
  store.s.upgrades[id] = st.lv + 1;
  store.save();
  syncCoins();
  sound.levelUp();
  game.vibrate(15);
  wash.stats = toolStats();
  const modal = ui.modalLayer.querySelector('.modal');
  const scroll = modal ? modal.scrollTop : 0;
  if (modal) {
    modal.innerHTML = new DOMParser().parseFromString(`<div>${upgradesHTML(upTab, store.s.coins)}</div>`, 'text/html').body.firstElementChild.innerHTML;
    modal.scrollTop = scroll;
    modal.querySelector(`[data-up="${id}"]`)?.classList.add('flash');
  }
  const msgs = { apprentice: '鸭鸭学徒上岗了！离线赚钱，还会帮你预冲其他工位', sofa: '候车沙发放好了，客人更有耐心', coffee: '咖啡香飘出来了，小费变多', neon: '霓虹招牌亮起来了！', bay2: '第二工位建好了！营业时点上方按钮切换', bay3: '第三工位建好了！' };
  ui.toast(`${u.name} 升到 Lv.${st.lv + 1}！${msgs[id] && st.lv === 0 ? ` ${msgs[id]}` : ''}`, 'good', 2600);
});

let albumTab = 'cars';
function openAlbum(tab = albumTab) {
  albumTab = tab;
  sound.click();
  game.act = {};
  ui.modal(albumHTML(tab), { cls: 'sheet', onClose: refreshHome });
}
ui.on('milestone', (key, el) => {
  const n = Number(key.replace('cars', ''));
  if (store.s.claimed[key]) return;
  store.s.claimed[key] = true;
  burstCoins(el, n * 60);
  openAlbum(albumTab);
});

function openTasks() {
  sound.click();
  game.act = {};
  ui.modal(tasksHTML(), { cls: 'sheet', onClose: refreshHome });
}
ui.on('claimTask', (id, el) => {
  const d = ensureDaily();
  const t = d.tasks.find((x) => x.id === id);
  if (!t || !taskState(t).done || d.claimed.includes(id)) return;
  d.claimed.push(id);
  burstCoins(el, t.reward);
  setTimeout(() => openTasks(), 350);
});
ui.on('claimBonus', (arg, el) => {
  const d = ensureDaily();
  if (d.bonus) return;
  d.bonus = true;
  const coins = 150 + store.s.level * 40;
  burstCoins(el, coins);
  const levels = addXP(60);
  const gift = { bomb: 1, time: 1 };
  addProps(gift);
  confetti(60);
  sound.fanfare();
  ui.toast(`神秘礼盒：¥${coins} + 60 经验 + ${propText(gift)}`, 'gold', 2800);
  setTimeout(() => {
    ui.closeModal(true);
    showLevelUps(levels, refreshHome);
  }, 900);
});

function openSettings() {
  sound.click();
  game.act = {};
  const back = game.screen === 'wash' && wash.active ? openPause : null;
  ui.modal(settingsHTML(), { onClose: back });
}
ui.on('toggle', (k, el) => {
  const st = store.s.settings;
  st[k] = !st[k];
  el.classList.toggle('on', st[k]);
  el.setAttribute('aria-checked', String(st[k]));
  if (k === 'music') sound.setMusic(st.music);
  if (k === 'sfx') sound.setSfx(st.sfx);
  store.save();
  sound.click();
});
ui.on('resetAsk', () => {
  ui.modal(confirmHTML('所有金币、等级和图鉴都会清空，无法恢复。', 'resetYes', '清空重来'));
});
ui.on('resetYes', () => {
  store.reset();
  location.reload();
});

function openPause() {
  if (game.screen !== 'wash' || !wash.active) return;
  sound.click();
  wash.pointerUp();
  game.act = {};
  ui.modal(pauseHTML());
}
ui.on('shopView', () => {
  if (game.screen === 'wash' && wash.active && !ui.modalOpen) wash.requestShop();
});
ui.on('setVersion', (v) => {
  // opened from a version's own link: switching opens the other version's link, with its own save
  if (params.has('v')) {
    if (v === store.s.settings.version) return;
    store.save();
    params.set('v', v.slice(1));
    location.search = params.toString();
    return;
  }
  store.s.settings.version = v;
  store.save();
  sound.click();
  refreshHome();
  // redraw whichever panel the choice was made in
  if (game.screen === 'wash' && wash.active && document.querySelector('.modal .pause')) ui.modal(pauseHTML());
  else openSettings();
});
ui.on('quitDay', () => {
  ui.closeModal(true);
  if (playVersion() === 'v6') { v6.show(false); goHome(); return; }
  wash.quit();
  // v5 has no "shop day" to go back to -- leaving a level returns to the level list.
  if (playVersion() === 'v5') openLevelSelect();
  else goHome();
});

function checkOffline() {
  const o = offlineEarnings();
  if (!o) return false;
  const rate = apprenticeRate(upg('apprentice'));
  let claimed = false;
  const finish = (mult) => {
    if (claimed) return;
    claimed = true;
    store.s.offlineFrom = Date.now();
    ui.closeModal(true);
    burstCoins(null, o.amount * mult);
    refreshHome();
  };
  game.act = {
    offline1: () => finish(1),
    offline2: () => {
      if (claimed || !adsLeft()) return;
      noteAd();
      ui.closeModal(true);
      simulateAd(() => finish(2));
    },
  };
  ui.modal(offlineHTML(o, rate), { dismiss: false });
  return true;
}

// ---------------------------------------------------------------- input

function local(e) {
  const r = canvas.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * game.W, ((e.clientY - r.top) / r.height) * game.H];
}
// v6 draws in a fixed 390x844 virtual space; map real stage coordinates back into it.
function localV6(e) {
  const [x, y] = local(e);
  return [(x * 390) / game.W, (y * 844) / game.H];
}
stage.addEventListener('pointerdown', () => sound.unlock(), { capture: true });
canvas.addEventListener('pointerdown', (e) => {
  if (ui.modalOpen) return;
  if (playVersion() === 'v9') { e.preventDefault(); staffRogue.down(...local(e)); try { canvas.setPointerCapture(e.pointerId); } catch {} return; }
  if (game.screen === 'v6') {
    e.preventDefault();
    const [x, y] = localV6(e);
    v6.pointerDown(x, y, e.pointerId);
    return;
  }
  if (game.screen !== 'wash') return;
  e.preventDefault();
  const [x, y] = local(e);
  wash.pointerDown(x, y, e.pointerId);
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    /* ignore */
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (playVersion() === 'v9') { staffRogue.move(...local(e)); return; }
  if (game.screen !== 'wash' && game.screen !== 'v6') return;
  if (game.screen === 'v6') { const [x, y] = localV6(e); v6.pointerMove(x, y, e.pointerId); }
  else { const [x, y] = local(e); wash.pointerMove(x, y, e.pointerId); }
});
const up = (e) => {
  if (playVersion() === 'v9') { staffRogue.up(); return; }
  if (game.screen === 'v6') v6.pointerUp(e.pointerId);
  else wash.pointerUp(e.pointerId);
};
canvas.addEventListener('pointerup', up);
// A cancelled pointer is not a decision: in v5 it must NOT consume a stroke.
canvas.addEventListener('pointercancel', () => {
  if (playVersion() === 'v9') { staffRogue.up(); return; }
  if (game.screen === 'v6') v6.pointerCancel();
  else wash.pointerUp();
});
canvas.addEventListener('pointerleave', () => {
  if (game.screen === 'v6') v6.pointerCancel();
  else wash.pointer.hover = false;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('keydown', (e) => {
  sound.unlock();
  if (game.screen === 'wash' && !ui.modalOpen) {
    const map = { Digit1: 'water', Digit2: 'scraper', Digit3: 'foam', Digit4: 'polisher' };
    if (map[e.code]) wash.selectTool(map[e.code]);
    if (e.code === 'Escape') openPause();
  } else if (e.code === 'Escape' && ui.modalDismissible) ui.closeModal();
});

let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    if (playVersion() === 'v9') staffRogue.action('pause','');
    wash.pointerUp();
    if (game.screen === 'wash' && wash.active && !ui.modalOpen) openPause();
    store.save();
    sound.suspend();
  } else {
    sound.resume();
    if (Date.now() - hiddenAt > 3 * 60e3 && game.screen === 'home' && !ui.modalOpen) checkOffline();
  }
});
window.addEventListener('pagehide', () => store.save());
setInterval(() => {
  if (!document.hidden) store.save();
}, 15000);

// ---------------------------------------------------------------- loop

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000) * game.speed;
  last = now;
  game.t += dt;
  if (playVersion() === 'v9' && !ui.modalOpen) staffRogue.update(dt);
  else if (game.screen === 'v6' && !ui.modalOpen) v6.update(dt);
  else if (game.screen === 'wash' && !ui.modalOpen) wash.update(dt);
  game.particles.update(dt);
  game.floaters.update(dt);
  game.flyers.update(dt);
  game.burst.update(dt, () => ui.coinTarget());
  if (game.shakeT > 0) game.shakeT = Math.max(0, game.shakeT - dt);
  if (game.flashA > 0) game.flashA = Math.max(0, game.flashA - dt * 2.2);
  if (!game.flyers.busy && !game.burst.busy && Math.round(game.displayCoins) !== store.s.coins) {
    game.displayCoins += (store.s.coins - game.displayCoins) * Math.min(1, dt * 8);
    if (Math.abs(store.s.coins - game.displayCoins) < 0.5) game.displayCoins = store.s.coins;
    ui.setCoins(Math.round(game.displayCoins));
  }
  ctx.setTransform(game.dpr, 0, 0, game.dpr, 0, 0);
  if (game.shakeT > 0) {
    const k = (game.shakeT / game.shakeDur) * game.shakeAmp;
    ctx.translate((Math.random() * 2 - 1) * k, (Math.random() * 2 - 1) * k);
  }
  if (playVersion() === 'v9') staffRogue.render(ctx);
  else if (game.screen === 'v6') v6.render(ctx);
  else if (game.screen === 'wash') wash.render(ctx);
  else drawHome(ctx, game);
  game.particles.render(ctx);
  ctx.setTransform(game.dpr, 0, 0, game.dpr, 0, 0);
  game.burst.render(ctx);
  game.flyers.render(ctx);
  game.floaters.render(ctx);
  if (game.flashA > 0) {
    ctx.fillStyle = `rgba(255,255,255,${game.flashA})`;
    ctx.fillRect(0, 0, game.W, game.H);
  }
}

// ---------------------------------------------------------------- boot

// Inside a claude.ai artifact viewer, `claude.hot` keeps progress across republishes
// (it also covers viewers whose browser blocks localStorage). Elsewhere it is absent.
function start(data) {
  if (data && data.save) {
    store.hydrate(data.save);
    sound.setSfx(store.s.settings.sfx);
    sound.setMusic(store.s.settings.music);
    game.displayCoins = store.s.coins;
    ensureDaily();
    store.save();
  }
  if (playVersion() === 'v9') {
    const note = document.querySelector('#side-note');
    if (note) note.innerHTML = `<h1>泡泡车行</h1><p>从街角两工位开张，把店开成街坊需要的洗车房。</p><ul><li>招人、排班、替班，留意员工体力</li><li>派员工招揽车辆，顾客等太久会离开</li><li>装修工位、保养设备，接住集中到店的车队</li></ul><p>拖动车身可支援清洗。按 Esc 暂停。</p>`;
  }
  warmNoise();
  if (playVersion() === 'v8' || playVersion() === 'v9') {
    goHome();
  } else if (store.s.day === 1 && store.s.stats.cars === 0) {
    beginDay();
  } else {
    goHome();
    if (!checkOffline()) store.s.offlineFrom = Date.now();
  }
  requestAnimationFrame(frame);
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ save: store.s }));
if (hot?.ready) hot.ready(start);
else start(hot?.data ?? {});

// ---------------------------------------------------------------- debug (?debug)

// Debug tools must never ship in the public Pages build: they can grant unlimited coins.
if (import.meta.env.DEV && /debug/.test(location.search)) {
  const bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;display:flex;gap:6px;flex-wrap:wrap;max-width:420px;font:12px sans-serif';
  const btn = (label, fn) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'padding:6px 8px;border-radius:8px;border:2px solid #23374D;background:#fff;cursor:pointer';
    b.onclick = fn;
    bar.appendChild(b);
  };
  btn('+¥500', () => {
    addCoins(500);
    syncCoins();
    refreshHome();
  });
  btn('+100XP', () => {
    const lv = addXP(100);
    ui.setLevel();
    if (game.screen === 'home') showLevelUps(lv, refreshHome);
  });
  btn('洗完这辆', () => wash.debugFinish());
  btn('结束今天', () => {
    if (game.screen === 'wash' && wash.active) {
      wash.pending = [];
      wash.queue = [];
      wash.debugFinish();
    }
  });
  btn('离线2h', () => {
    store.s.lastSeen = Date.now() - 2 * 3600e3;
    store.s.offlineFrom = store.s.lastSeen;
    checkOffline();
  });
  btn('重置', () => {
    store.reset();
    location.reload();
  });
  document.body.appendChild(bar);
}

if (import.meta.env.DEV) window.__bb = { game, wash, v6, store, sound };
