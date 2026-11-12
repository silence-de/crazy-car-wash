import './community.css';
import { store, playVersion } from './save.js';
import { sound } from './audio.js';
import { avatarURL } from './avatar.js';
import { carThumb, ICON } from './ui.js';
import { CARS } from './config.js';
import { CommunityRun } from './community-run.js';
import { CONTRACTS, NEIGHBORS, communityState, available, nextMain, unlockedEquipment, selectedEquipment, contractById, finishContract } from './community-data.js';

const money = n => Math.floor(n).toLocaleString('zh-CN');
const avatar = id => { const n = NEIGHBORS[id]; return `<img src="${avatarURL(n.species, n.color, 'happy', 100)}" alt="${n.name}"/>`; };
const button = (act, arg, text, cls = '') => `<button class="btn ${cls}" data-act="${act}" data-arg="${arg}">${text}</button>`;

function shopArt(state) {
  const sign = state.completed.opening, board = state.completed.deliveries, party = state.completed.filmnight, flowers = state.completed.flowers;
  return `<svg class="community-shop" viewBox="0 0 360 180" role="img" aria-label="${sign ? '修好招牌的' : '刚开张的'}洗车店${flowers ? '，门前摆着阿橘送的花' : ''}${board ? '，已挂上街坊预约板' : ''}${party ? '，点亮了放映夜彩旗' : ''}">
    <defs><linearGradient id="cs-sky" x2="0" y2="1"><stop stop-color="#b9e8ef"/><stop offset="1" stop-color="#fff1cd"/></linearGradient><linearGradient id="cs-wall" x2="0" y2="1"><stop stop-color="#fff9e5"/><stop offset="1" stop-color="#f6d99a"/></linearGradient></defs>
    <rect width="360" height="180" rx="22" fill="url(#cs-sky)"/><circle cx="310" cy="34" r="21" fill="#ffe895"/>
    <path d="M12 49h65M267 66h61" stroke="#fff" stroke-width="12" stroke-linecap="round"/><path d="M0 148h360v32H0" fill="#c5d6c6"/>
    <g stroke="#23374d" stroke-width="2.7" stroke-linejoin="round"><path d="M60 76l120-36 120 36v80H60z" fill="url(#cs-wall)"/>
    <rect x="146" y="85" width="117" height="71" rx="15" fill="#36566a"/><path d="M157 96h94M157 105h94" stroke="#7196a5"/>
    <rect x="79" y="93" width="43" height="63" rx="7" fill="#8ad5b8"/><rect x="87" y="102" width="27" height="24" rx="4" fill="#d4f1f2"/><circle cx="113" cy="137" r="2" fill="#23374d"/>
    <g transform="rotate(${sign ? 0 : -6} 180 51)"><rect x="112" y="29" width="140" height="39" rx="11" fill="${sign ? '#ffd35c' : '#dfc6a0'}"/><text x="182" y="54" text-anchor="middle" font-size="21" font-weight="900" fill="#23374d" stroke="none">泡泡车行</text>${sign ? '' : '<path d="M132 30l-4 20 10 17" fill="none"/>'}</g>
    <path d="M135 78h140v13H135z" fill="#ff9b83"/><path d="M145 78v13m20-13v13m20-13v13m20-13v13m20-13v13m20-13v13m20-13v13" stroke="#fff4dd" stroke-width="8"/>
    <path d="M166 140v-12q0-13 15-13h42q15 0 15 13v12z" fill="#8bd5e8"/><path d="M178 116l7-12h31l9 12" fill="#d6f5ff"/><circle cx="180" cy="142" r="7" fill="#23374d"/><circle cx="224" cy="142" r="7" fill="#23374d"/>
    ${board ? '<rect x="277" y="102" width="38" height="49" rx="4" fill="#a47f57"/><path d="M284 110h24v32h-24z" fill="#fffdf7"/><path d="M288 118h16m-16 8h16m-16 8h11" stroke-width="2"/>' : ''}
    ${flowers ? [43,326].map(x => `<path d="M${x-11} 145h22l-4 19h-14z" fill="#ed9c7c"/><path d="M${x} 145v-21" stroke="#438f68"/><circle cx="${x}" cy="123" r="9" fill="#ffbdc4"/><circle cx="${x}" cy="123" r="3" fill="#ffd35c"/>`).join('') : ''}
    ${party ? '<path d="M10 20q170 39 340 0" fill="none"/><path d="M48 29l10 20 12-16m37 5l10 20 12-18m40 2l11 21 11-21m39-2l12 18 10-20m36-5l12 16 10-20" fill="#ff9b83"/>' : ''}
    </g><g fill="#fff" opacity=".8"><circle cx="18" cy="113" r="8"/><circle cx="336" cy="93" r="5"/><circle cx="29" cy="88" r="4"/></g></svg>`;
}

export class Community {
  constructor(game, wash, stage, navigate) {
    this.game = game; this.wash = wash; this.ui = game.ui; this.navigate = navigate;
    this.hub = document.createElement('section');
    this.hub.className = 'community-hub hidden';
    this.hub.setAttribute('aria-label', '街坊洗车店');
    stage.append(this.hub);
    this.objective = document.createElement('section');
    this.objective.className = 'community-objective hidden';
    this.objective.setAttribute('aria-live', 'polite');
    this.ui.wash.append(this.objective);
    this.ui.on('communityOpen', id => this.open(id));
    this.ui.on('communityBegin', id => this.begin(id));
    this.ui.on('communityHome', () => { this.ui.closeModal(true); this.navigate.home(); });
    this.ui.on('communityGear', id => {
      const s = this.state;
      if (!unlockedEquipment(s).some(e => e.id === id)) return;
      s.equipment = id; store.save(); sound.click(); this.show();
    });
    this.ui.on('communityNeighbor', id => this.neighbor(id));
  }
  get state() { return communityState(store.s); }
  clearFeedback() {
    this.ui.fx.querySelector('[data-toasts]').replaceChildren();
    this.ui.fx.querySelector('[data-banner]').classList.remove('show');
    this.ui.coach(null);
  }
  visible(on) {
    this.hub.classList.toggle('hidden', !on);
    this.ui.wash.classList.toggle('community-wash', playVersion() === 'v8');
    this.objective.classList.toggle('hidden', on || playVersion() !== 'v8');
    this.ui.fx.classList.toggle('community-fx', !on && playVersion() === 'v8');
  }
  show() {
    this.clearFeedback();
    this.visible(true);
    const s = this.state, main = nextMain(s);
    const count = CONTRACTS.filter(c => c.kind === 'main' && s.completed[c.id]).length;
    this.hub.innerHTML = `<header class="community-header"><div><span class="community-eyebrow">泡泡车行 · 社区篇</span><h1>${count === 3 ? '街坊都记住了这里' : '从一家街角小店开始'}</h1></div><button class="round-btn" data-act="settings" aria-label="设置">${ICON.gear}</button></header>
      <div class="community-chapter"><span>第一章 · 街坊的第一声招呼</span><b>${count} / 3</b></div>
      ${shopArt(s)}
      <div class="community-changes"><span class="${s.completed.opening ? 'is-done' : ''}">${s.completed.opening ? '✓' : '○'} 招牌</span><span class="${s.completed.deliveries ? 'is-done' : ''}">${s.completed.deliveries ? '✓' : '○'} 预约板</span><span class="${s.completed.filmnight ? 'is-done' : ''}">${s.completed.filmnight ? '✓' : '○'} 放映夜</span></div>
      ${main ? this.mainCard(main) : `<article class="community-main community-finale"><span class="community-eyebrow">第一章完成</span><h2>广场上，给你留了一个位置</h2><p>从第一辆车，到送街坊一起出发。现在，这块招牌已经有人记得了。</p>${button('communityNeighbor', 'chen', '读读老陈的留言', 'primary wide')}</article>`}
      <section class="community-equipment"><div class="community-section-title"><h2>出门前，选个顺手的喷头</h2><span>${unlockedEquipment(s).length} / 3</span></div><div class="community-gears">${unlockedEquipment(s).map(e => `<button data-act="communityGear" data-arg="${e.id}" class="community-gear ${s.equipment === e.id ? 'selected' : ''}" aria-pressed="${s.equipment === e.id}"><span>${e.icon} ${e.name}</span><small>${e.desc}</small></button>`).join('')}</div>${unlockedEquipment(s).length === 1 ? '<small class="community-note">帮街坊完成心愿，会收到新的喷头。</small>' : ''}</section>
      <section><div class="community-section-title"><h2>街坊的小心愿</h2><span>随时可做</span></div><div class="community-side-list">${CONTRACTS.filter(c => c.kind === 'side').map(c => `<button class="community-side ${available(c,s) ? '' : 'locked'}" data-act="communityOpen" data-arg="${c.id}" ${available(c,s) ? '' : 'disabled'}><span class="community-side-icon">${c.icon}</span><span><b>${c.title}${s.completed[c.id] ? ' ✓' : ''}</b><small>${available(c,s) ? c.reward : `完成「${contractById(c.needs[0]).title}」后收到来信`}</small></span><span aria-hidden="true">${available(c,s) ? '›' : '○'}</span></button>`).join('')}</div></section>
      <section><div class="community-section-title"><h2>慢慢熟悉的面孔</h2><span>点头像听听近况</span></div><div class="community-neighbors">${Object.entries(NEIGHBORS).map(([id,n]) => `<button data-act="communityNeighbor" data-arg="${id}">${avatar(id)}<b>${n.name}</b><small>${s.visits[id] ? `来过 ${s.visits[id]} 次` : '还没见面'}</small></button>`).join('')}</div></section>
      ${count ? `<section class="community-archive"><div class="community-section-title"><h2>已完成的委托</h2><span>可再帮一次</span></div>${CONTRACTS.filter(c => c.kind === 'main' && s.completed[c.id]).map(c => `<button data-act="communityOpen" data-arg="${c.id}">${c.icon} ${c.title}<span>${c.wish && !s.wishes[c.id] ? '还有一个小心愿' : '再洗一次'} ›</span></button>`).join('')}</section>` : ''}
      <footer class="community-footer">这家小店的营业收入 <b>¥${money(store.s.coins)}</b>${s.ticket ? '<span>🎟 已收藏老陈的电影票根</span>' : ''}</footer>`;
    this.hub.scrollTop = 0;
  }
  mainCard(c) {
    const n = NEIGHBORS[c.speaker];
    return `<article class="community-main"><span class="community-eyebrow">主线委托 ${c.number} · ${c.subtitle}</span><h2>${c.title}</h2><div class="community-quote">${avatar(c.speaker)}<p><b>${n.name}</b>：“${c.intro}”</p></div><div class="community-reward">完成后 · ${c.reward}</div>${button('communityOpen', c.id, '看看这份委托 →', 'primary wide')}</article>`;
  }
  open(id) {
    const c = contractById(id);
    if (!c || !available(c, this.state)) return;
    sound.click();
    const intro = c.id === 'ticket' && this.state.completed.filmnight ? '放映夜那天谢谢你。还有件小事：我有张旧票根夹在老车上，被泥盖住了，想请你帮我找回来。' : c.intro;
    this.ui.modal(`<div class="community-brief"><span class="community-eyebrow">${c.kind === 'main' ? `主线委托 ${c.number}` : '可选 · 街坊心愿'}</span><h2>${c.title}</h2><div class="community-quote">${avatar(c.speaker)}<p>${intro}</p></div><div class="community-car-list">${c.cars.map(v => `<figure><img src="${carThumb(v.type, '#67C2EE')}" alt="${CARS[v.type].name}"/><figcaption>${NEIGHBORS[v.owner].name}<small>${CARS[v.type].name}</small></figcaption></figure>`).join('')}</div><div class="community-rule"><b>这次怎么帮忙</b><p>${c.focus}</p></div>${c.wish ? `<div class="community-wish"><b>额外心愿 · 不影响主线</b><p>${c.wish}</p></div>` : ''}<div class="community-reward">${this.state.completed[id] ? '回访委托 · 设备和店铺奖励已领取' : `完成后 · ${c.reward}`}</div><p class="community-note">当前：${selectedEquipment(this.state).name}。洗净全部 ${c.cars.length} 辆车即可完成，街坊会等你。</p><div class="community-actions">${button('communityHome','','先回店看看','ghost')}${button('communityBegin',id,'接下这份托付','primary')}</div></div>`, { dismiss: false });
  }
  begin(id) {
    const c = contractById(id);
    if (!c || !available(c,this.state) || (this.game.screen === 'wash' && !this.wash.closing)) return;
    this.ui.closeModal(true);
    this.clearFeedback();
    this.ui.fx.classList.add('community-fx');
    this.hub.classList.add('hidden');
    this.game.screen = 'wash'; this.ui.show('wash'); this.ui.coach(null);
    this.ui.wash.classList.add('community-wash'); this.objective.classList.remove('hidden');
    this.navigate.resize();
    store.s.seen.tutorial = true; // The contract brief and objective replace the legacy day-one overlay.
    this.wash.startDay();
    this.wash.run = new CommunityRun(this.wash, c, this.state, { hud: r => this.hud(r), complete: r => this.complete(c,r), carReady: () => this.ui.fx.querySelector('[data-toasts]').replaceChildren() });
    this.ui.setRogueMode(true);
    this.wash.run.setup();
    this.lastHud = '';
    this.hud(this.wash.run);
    sound.startMusic('shift');
    this.ui.banner(c.title, '洗净即可完成 · 街坊会等你', 'gold');
  }
  hud(run) {
    const c = run.contract, sc = this.wash;
    const key = `${c.id}:${sc.served}:${sc.cur?.communityId}:${run.order.join(',')}`;
    if (key === this.lastHud) return;
    this.lastHud = key;
    const waiting = c.id === 'deliveries' && !run.order.includes('chi-delivery');
    this.objective.innerHTML = `<div><span>${c.kind === 'main' ? '主线' : '心愿'} · ${c.title}</span><b>${sc.served} / ${c.cars.length} 辆</b></div><small>${waiting ? '小心愿：点阿驰头像，让他在老陈之前出发' : c.id === 'ticket' ? '找回旧票根，再把老车抛亮' : sc.cur?.plan.dull ? '泥与泡沫洗净后，继续拖动自动抛光' : '按住车身拖动，洗净后接待下一位街坊'}</small>`;
  }
  complete(c, result) {
    const done = finishContract(this.state, c.id, result);
    if (!done) return;
    this.clearFeedback();
    store.save(); sound.stopLoops(); sound.setRushMusic(false); sound.fanfare();
    this.game.flyers.flush(); this.game.burst.flush();
    const pending = nextMain(this.state);
    const nextText = pending ? `下一份托付 · ${pending.title}` : '第一章完成 · 去看看街坊留下了什么';
    const nextLine = c.id === 'ticket' && this.state.completed.filmnight ? '老陈想留一封信在店里。回去看看他怎么说。' : c.next;
    this.ui.modal(`<div class="community-result"><span class="community-eyebrow">${done.first ? '托付完成' : '谢谢你再次帮忙'}</span><h2>${c.id === 'filmnight' ? '今晚，街坊给你留了位置' : '这家店，又被多记住了一点'}</h2><div class="community-quote">${avatar(c.speaker)}<p>${c.outcome}</p></div>${c.wish ? `<div class="community-wish"><b>${done.wish ? '✓ 阿驰先出发了' : '这次心愿还没完成'}</b><p>${done.wish ? '“饭还是热的！下次我再来。”' : '老陈说没关系。主线已完成，可以回访时再安排一次接车顺序。'}</p></div>` : ''}<div class="community-reward">${done.first ? `✓ ${c.reward}` : '街坊回访 · 首次奖励已领取'}</div><div class="community-income"><span>本次洗净 ${c.cars.length} 辆车</span><b>收入 ¥${money(result.income)}</b></div><p>${nextLine}</p><p class="community-next">${nextText}</p>${button('communityHome','','回店，看看新的变化','primary wide')}</div>`, { dismiss: false });
  }
  neighbor(id) {
    const n = NEIGHBORS[id]; if (!n) return;
    const s = this.state;
    let line = n.note;
    if (id === 'orange' && s.completed.flowers) line = '门口那两盆花还好吗？以后街坊问路，我就说：找门前有花的洗车店。';
    if (id === 'chi' && s.wishes.deliveries) line = '上回谢谢你让我先出发！饭送到的时候还是热的。下次收工我再来。';
    if (id === 'chen' && s.completed.filmnight) line = s.filmWithTicket ? '你找回的那张票根，我带到放映夜了。谢谢你让老车、还有我们的旧故事，重新亮起来。' : s.ticket ? '放映夜结束了，你还惦记着我的旧票根。谢谢你，这份回忆终于找回来了。' : '今晚的放映很顺利。等你有空，再帮我找找老车里那张旧票根吧。';
    if (id === 'man' && s.completed.deliveries) line = '预约板上的字我写好啦。看见大家都愿意把车交给你，我就放心了。';
    this.ui.modal(`<div class="community-letter"><div class="community-portrait">${avatar(id)}</div><span class="community-eyebrow">${n.role} · ${s.visits[id] ? '熟悉的街坊' : '还没打过招呼'}</span><h2>${n.name}的留言</h2><p>${line}</p>${button('communityHome','','回到店里','primary wide')}</div>`, { dismiss: false });
  }
}
