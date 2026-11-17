import {crewStats,trainingLevel} from './crew-rules.js';
import './staff-rogue.css';
import { buildCar } from './carArt.js';
import { WashCar } from './dirt.js';
import { Worker } from './staff.js';
import { store } from './save.js';
import { avatarURL } from './avatar.js';
import { Rng } from './util.js';
import { sound } from './audio.js';
import { boostOrderMark, boostTimeFraction, specialBonus, precisionTargets, zoneDirt, SPECIAL_TARGET_RADIUS } from './run-rules.js';

export const CREW = [
  {id:'duck',name:'小黄',species:'duck',color:'#FFD95A',desc:'擅长揽客 · 洗完车给同事加速',tools:['water','foam','scraper']},
  {id:'rabbit',name:'棉棉',species:'rabbit',color:'#F7F2EC',desc:'擅长泡沫 · 覆盖更广',tools:['water','foam','scraper']},
  {id:'dog',name:'阿旺',species:'dog',color:'#E3A35F',desc:'擅长冲洗和刮厚泥',tools:['water','foam','scraper']},
];
export const SHIFTS = [
  {name:'街角开业日',person:'阿橘',story:'先让街坊记住这家店。小车为主，试试两位员工怎么配合。',duration:75,gap:9,goal:7,mud:.5,award:'修好店铺招牌',seed:9101},
  {name:'午间配送潮',person:'阿驰',story:'饭点要到了，外卖车和货车一起来。队列头像可点选，先帮谁由你决定。',duration:100,gap:8,goal:10,mud:.65,award:'挂上社区预约板',seed:9102},
  {name:'雨后车队',person:'老陈',story:'郊外回来一身泥。先预洗软化，再集中冲开厚泥，给最后的车队留点余力。',duration:120,gap:9,goal:11,mud:.85,award:'点亮街坊服务牌',seed:9103},
];
export const BOOSTS = [
  {id:'wide',name:'加宽水枪',effect:'冲洗范围',value:15,unit:'%',max:2,icon:'💦'},
  {id:'pressure',name:'提高水压',effect:'冲洗力度',value:20,unit:'%',max:2,icon:'⚡'},
  {id:'foam',name:'泡沫接力',effect:'冲洗已软化污渍',value:45,unit:'%',max:2,icon:'🫧'},
  {id:'handoff',name:'洗完接力',effect:'洗完一辆，其他工位加速',impact:'+35% · 6 秒',max:1,icon:'🤝'},
  {id:'turnover',name:'更快接车',effect:'出站 1.8 → 0.3 秒',impact:'新车加速 3 秒',max:1,icon:'🚗'},
  {id:'coffee',name:'热咖啡',effect:'顾客等候耐心',value:12,unit:' 秒',max:2,icon:'☕'},
  {id:'prewash',name:'进站预洗',effect:'新车先清掉薄泥',value:15,unit:'%',max:2,icon:'🚿'},
  {id:'burst',name:'刮泥连击',effect:'刮掉厚泥时清洁周围',impact:'范围清洁',max:1,firstShift:2,icon:'💥'},
];
const boostById = Object.fromEntries(BOOSTS.map(card=>[card.id,card]));

export class Colleague extends Worker {
  constructor(def, run) { super({...def,unlock:0}); this.run=run; }
  can() { return true; }
  get stats(){
    const id=this.def.id,training=trainingLevel(this.run.save,id),stars=this.stars||1;
    if(this.statsTraining!==training||this.statsStars!==stars){
      this.statsTraining=training;this.statsStars=stars;
      this.cachedStats=crewStats(id,training,stars);
    }
    return this.cachedStats;
  }
  wash(car,s,dt) {
    const run=this.run,k=run.cards,r=25/s*(1+.15*(k.wide||0));
    this.tool=this.toolHere(car,r);
    const stats=this.stats;
    const speed=.58*(this.boost>0?1.35:1)*(1+.25*((this.stationLevel||1)-1));
    const water=7.5*speed*(1+(run.pumpBonus||0)/100)*(1-(this.equipmentWear||0))*(1+.2*(k.pressure||0))*stats.water/100;
    if(this.tool==='foam') car.foamSpray(this.x,this.y,32/s*(this.def.id==='rabbit'?1.25:1),dt,3.4*speed*stats.foam/100);
    else if(this.tool==='scraper') {
      const before=car.objects.filter(o=>o.kind==='caked'&&!o.dead);
      car.scrape(this.px,this.py,this.x,this.y,20/s,speed*1.6*stats.scrape/100);
      if(k.burst)for(const o of before)if(o.dead)car.water(o.x,o.y,55/s,.6,6);
    } else {
      const soft=car.objects.some(o=>!o.dead&&o.softened&&Math.hypot(o.x-this.x,o.y-this.y)<r+o.r);
      car.water(this.x,this.y,r,dt,water*(soft&&k.foam?1+.45*k.foam:1));
    }
    this.boost=Math.max(0,(this.boost||0)-dt);
  }
}

export class StaffRogue {
  constructor(game,stage) {
    this.game=game;this.root=document.createElement('section');this.root.className='sr hidden';stage.append(this.root);
    this.root.addEventListener('click',e=>{const b=e.target.closest('[data-sr]');if(b&&!b.disabled){sound.unlock();this.action(b.dataset.sr,b.dataset.arg);}});
    this.pointer=null;this.running=false;this.selected=0;
  }
  get save(){return store.s.staffRogue ||= {cleared:0,coins:0,training:{},team:['duck','rabbit'],cafe:false};}
  avatar(id){const n=CREW.find(c=>c.id===id);return `<img alt="${n.name}" src="${avatarURL(n.species,n.color,'happy',80)}"/>`;}
  button(act,arg,text,cls=''){const disabled=act==='train'&&(this.save.coins<60||(this.save.training[arg]||0)>=3)||act==='cafe'&&(this.save.cafe||this.save.coins<100)||act==='begin'&&+arg>this.save.cleared;return `<button ${disabled?'disabled':''} class="${cls}" data-sr="${act}" data-arg="${arg}">${text}</button>`;}
  show(){this.running=false;this.pointer=null;this.root.classList.remove('hidden');this.home();}
  hide(){this.running=false;this.root.classList.add('hidden');this.dispose();}
  dispose(){for(const b of this.bays||[])b.car?.dispose();this.bays=[];}
  home(){
    const s=this.save;this.mode='home';
    this.root.innerHTML=`<div class="sr-scroll"><header><small>泡泡车行 · 员工肉鸽试营业</small><h1>街坊的车，交给我们</h1><p>配好两位员工，营业时安排工位、拖动支援，再把强化组合起来。</p></header><div class="sr-shop">🏠 <b>${['街角小店','招牌修好了','有了预约板','社区服务站'][Math.min(3,s.cleared)]}</b><span>店铺资金 ¥${s.coins}</span></div><h2>两位上岗，一位候补</h2><small>点击已上岗员工可对调位置；候补可换入一号位。</small><div class="sr-crew">${CREW.map(c=>`<article>${this.avatar(c.id)}<b>${c.name} · Lv.${(s.training[c.id]||0)+1}</b><small>${c.desc}</small>${this.button('team',c.id,s.team.includes(c.id)?`✓ ${s.team.indexOf(c.id)+1}号工位`:'换入一号工位',s.team.includes(c.id)?'chosen':'')}${this.button('train',c.id,(s.training[c.id]||0)>=3?'已完成培训':'培训 ¥60','minor')}</article>`).join('')}</div><div class="sr-cafe"><span><b>☕ 咖啡角</b><small>顾客基础耐心 +10 秒</small></span>${this.button('cafe','',s.cafe?'已建成':'建设 ¥100',s.cafe?'chosen':'')}</div><h2>社区主线 <small>${s.cleared}/3</small></h2>${SHIFTS.map((m,i)=>`<article class="sr-mission"><small>${i+1} · ${m.person}的托付</small><h3>${m.name}${i<s.cleared?' ✓':''}</h3><p>${m.story}</p><small>${m.duration} 秒营业 · 完成 ${m.goal} 单 · ${m.award}</small>${this.button('begin',i,i>s.cleared?'完成前一关后开放':i<s.cleared?'再营业一次':'开始这班营业','primary')}${i>s.cleared?'<span class="sr-lock">尚未开放</span>':''}</article>`).join('')}<p class="sr-note">试营业版：3 位员工、2 个工位、8 项强化。培训最多三级，每级基础作业 +12%。旧版本存档独立。</p></div>`;
  }
  action(a,arg){
    const s=this.save;
    if(a==='team'&&this.mode==='home'){if(s.team.includes(arg))s.team.reverse();else s.team[0]=arg;store.save();this.home();}
    if(a==='train'&&this.mode==='home'){if(s.coins>=60&&(s.training[arg]||0)<3){s.coins-=60;s.training[arg]=(s.training[arg]||0)+1;store.save();this.home();}}
    if(a==='cafe'&&this.mode==='home'&&!s.cafe&&s.coins>=100){s.coins-=100;s.cafe=true;store.save();this.home();}
    if(a==='begin'&&this.mode==='home'&&+arg<=s.cleared&&SHIFTS[+arg])this.begin(+arg);
    if(a==='pause'&&this.running&&this.mode==='run'){this.mode='pause';this.pointer=null;this.panel('<h2>员工也歇一会儿</h2><p>继续后所有车辆、等待和工序一起恢复。中途回店不结算本班。</p>'+this.button('resume','','继续营业','primary')+this.button('home','','回店'));}
    if(a==='resume'&&this.mode==='pause'){this.mode='run';this.overlay.remove();}
    if(a==='home'&&['pause','result'].includes(this.mode)){this.running=false;this.dispose();this.home();}
    if(a==='swap'&&this.mode==='run'){const ids=this.bays.map(b=>b.worker.def.id).reverse();this.bays.forEach((b,i)=>{b.worker=new Colleague(CREW.find(c=>c.id===ids[i]),this);b.change=2;});this.paintHud();}
    if(a==='skill'&&this.mode==='run'){this.armed=this.energy>=1&&!this.armed;this.paintHud();}
    if(a==='pick'&&this.mode==='pick'&&this.offers.includes(arg)){this.cards[arg]=(this.cards[arg]||0)+1;if(arg==='coffee')this.queue.forEach(c=>c.wait+=12);this.mode='run';this.overlay.remove();this.paintHud();}
    if(a==='queue'&&this.mode==='run'){this.selected=+arg;this.paintHud();}
  }
  begin(index){
    this.dispose();this.index=index;this.mission=SHIFTS[index];this.rng=new Rng(this.mission.seed);this.mode='run';this.running=true;this.time=0;this.served=0;this.lost=0;this.income=0;this.queue=[];this.serial=0;this.next=0;this.cards={};this.energy=1;this.armed=false;this.pickN=0;this.selected=0;this.wave=0;this.hudT=0;
    this.bays=this.save.team.map(id=>({car:null,worker:new Colleague(CREW.find(c=>c.id===id),this),change:0,turn:0}));
    this.root.innerHTML=`<header class="sr-hud"></header><div class="sr-stations">${this.bays.map((b,i)=>`<div class="sr-station"><div>${this.avatar(b.worker.def.id)}<b data-worker="${i}"></b></div><small data-work="${i}"></small><div class="sr-meter"><i data-progress="${i}"></i></div></div>`).join('')}</div><footer class="sr-controls"><div class="sr-queue"></div><div class="sr-buttons">${this.button('swap','','⇄ 调换员工')}${this.button('skill','','⚡ 定点强冲')}</div><div class="sr-cards"></div><small>按住工位内车身拖动来支援 · 其他员工照常工作</small></footer>`;
    this.paintHud();
  }
  panel(html){this.pointer=null;this.overlay=document.createElement('div');this.overlay.className='sr-overlay';this.overlay.innerHTML=`<div class="sr-panel">${html}</div>`;this.root.append(this.overlay);}
  offer(){
    const pool=BOOSTS.filter(card=>this.index>=(card.firstShift||0)&&(this.cards[card.id]||0)<card.max);
    if(!pool.length)return;
    this.mode='pick';
    this.offers=[];
    while(this.offers.length<3&&pool.length){
      const index=this.rng.int(0,pool.length-1);
      this.offers.push(pool.splice(index,1)[0].id);
    }
    const options=this.offers.map(id=>{
      const card=boostById[id],level=this.cards[id]||0;
      const total=level?card.value*(level+1):card.value;
      const impact=card.impact||(id==='prewash'?`${total}%`:`+${total}${card.unit}`);
      const effect=level?`${card.effect} · 原 ${id==='prewash'?'':'+'}${card.value*level}${card.unit}`:card.effect;
      return this.button('pick',id,`<i class="boost-icon" aria-hidden="true">${card.icon}</i><span class="boost-info"><b>${card.name}${level?' Ⅱ':''}</b><small>${effect}</small></span><strong>${impact}</strong>`,'sr-card');
    });
    this.panel(`<section class="boost-picker"><header><h2>选一项强化</h2><small>仅本轮 · 已暂停</small></header>${options.join('')}</section>`);
  }
  arrive(){const id=++this.serial,type=this.index===2?this.rng.pick(['pickup','suv','mini']):this.index===1?this.rng.pick(['scooter','van','mini']):this.rng.pick(['mini','sedan','taxi']);this.queue.push({id,type,seed:this.rng.int(1,1e8),wait:this.patience(),plan:{mud:this.mission.mud,leaves:this.rng.int(0,2),stickers:this.index===1?1:0,caked:this.index===2?2:0,poop:this.index>0?1:0,oil:0,treasures:[]}});}
  patience(){return 45+(this.save.cafe?10:0)+12*(this.cards.coffee||0);}
  leave(customer){this.lost++;}
  waveSize(){return 2;}
  wavePlan(){return [{at:.55,size:this.waveSize()}];}
  offerIfDue(){
    if(this.mode!=='run'||this.pickN>=6||this.served<boostOrderMark(this.index,this.pickN)||this.time<this.mission.duration*boostTimeFraction(this.pickN)||this.armed||this.pointer)return false;
    this.pickN++;this.offer();return true;
  }
  admit(){
    if(this.queue.length<(this.queueCapacity||4))this.arrive();
    else this.lost++;
  }
  carPaint(){return '#67C2EE';}
  nextCustomerIndex(){return Math.max(0,this.queue.findIndex(c=>c.id===this.selected));}
  addWear(b){b.wear=Math.min(.36,(b.wear||0)+.028);}
  seat(b,c){b.customer=c;b.model=buildCar(c.type,{paint:this.carPaint(c)});b.car=new WashCar(b.model,c.plan,c.seed,1);b.age=0;b.tail=0;b.manualWork=0;b.lastPayment=0;b.carScale=this.rects()[this.bays.indexOf(b)].scale;b.worker.car=null;
    const keep=1-Math.min(.3,.15*(this.cards.prewash||0));for(const i of b.car.g.cells){b.car.mud.set(i,b.car.mud.amt[i]*keep);b.car.film.set(i,b.car.film.amt[i]*keep);}b.car.mud.markAll();b.car.film.markAll();if(this.cards.turnover)b.worker.boost=3;
    b.precision=c.special?{targets:precisionTargets(b.car,!!c.reverse),next:0,until:c.timed?this.time+7:Infinity}:null;
  }
  recordManualWash(bay,x,y,apply){
    const order=bay.precision,target=order?.targets[order.next];
    const aimed=target&&this.time<=order.until&&Math.hypot(x-target.x,y-target.y)<=SPECIAL_TARGET_RADIUS;
    const zoneBefore=aimed?zoneDirt(bay.car,target.indices):0;
    const progress=bay.car.progress();
    apply();
    const delta=Math.max(0,bay.car.progress()-progress);
    bay.manualWork+=delta;
    if(aimed){
      target.removed+=Math.max(0,zoneBefore-zoneDirt(bay.car,target.indices));
      if(target.removed>=target.goal){order.next++;sound.ding(order.next);}
    }
    return delta;
  }
  precisionComplete(bay){
    return !!bay.precision?.targets.length&&bay.precision.next===bay.precision.targets.length;
  }
  update(dt){if(!this.running||this.mode!=='run')return;this.time+=dt;
    if(this.time<this.mission.duration){this.next-=dt;if(this.next<=0){this.admit();this.next=this.mission.gap;}const wave=this.wavePlan()[this.wave];if(wave&&this.time>this.mission.duration*wave.at){this.wave++;for(let i=0;i<wave.size;i++)this.admit();this.next+=this.mission.gap;}}
    for(let i=this.queue.length-1;i>=0;i--)if((this.queue[i].wait-=dt)<=0){this.leave(this.queue.splice(i,1)[0]);}
    for(const [i,b]of this.bays.entries()){
      b.change=Math.max(0,b.change-dt);b.turn=Math.max(0,b.turn-dt);
      if(!b.car&&b.worker&&b.turn<=0&&this.queue.length){const c=this.queue.splice(this.nextCustomerIndex(),1)[0];if(c.id===this.selected)this.selected=0;this.seat(b,c);}
      if(!b.car)continue;b.carScale=this.simulationScale||this.rects()[i].scale;b.age+=dt;
      if(b.change<=0&&b.worker){b.worker.stationLevel=b.level||1;b.worker.equipmentWear=b.wear||0;b.worker.update(b,dt,this.time);}
      if(this.pointer?.bay===i)this.support(b,dt);
      b.car.update(dt,this.time);b.car.events.length=0;
      if(b.car.progress()>.96){b.tail+=dt;if(b.tail>1.5)b.car.sweepUp();}
      if(b.car.isComplete()){
        this.addWear(b);b.paidAt=this.time;sound.coinTick();this.served++;
        const basePrice=20+this.index*5,bonus=specialBonus(basePrice,this.precisionComplete(b),this.modifier);
        b.lastPayment=basePrice+bonus;b.specialSuccess=bonus>0;this.income+=b.lastPayment;this.energy=Math.min(1,this.energy+.2+(bonus>0?.2:0));
        if(this.shiftStats){
          if((b.manualWork||0)>0)this.shiftStats.manualOrders++;
          if(b.customer.special){this.shiftStats.specialCompleted+=Number(bonus>0);this.shiftStats.specialBonus+=bonus;}
        }
        if(b.worker?.def.id==='duck'||this.cards.handoff)for(const other of this.bays)if(other!==b&&other.worker)other.worker.boost=6;
        if(this.pointer?.bay===i)this.pointer=null;
        b.car.dispose();b.car=null;b.turn=this.cards.turnover ? .3 : 1.8;
      }
    }
    const closing=this.time>=this.mission.duration;
    if(closing&&((!this.queue.length&&this.bays.every(b=>!b.car))||this.time>=this.mission.duration+25)){
      this.finish();
      return;
    }
    this.offerIfDue();
    this.hudT-=dt;if(this.hudT<=0){this.hudT=.15;this.paintHud();}
  }
  support(b,dt){const before=b.car.progress();const p=this.pointer,r=this.rects()[p.bay],x=(p.x-r.cx)/r.scale,y=(p.y-r.cy)/r.scale;const w=b.worker,ox=w.x,oy=w.y,px=w.px,py=w.py;w.px=(p.px-r.cx)/r.scale;w.py=(p.py-r.cy)/r.scale;w.x=x;w.y=y;w.boost=Math.max(w.boost||0,.1);w.wash(b.car,r.scale,dt);w.x=ox;w.y=oy;w.px=px;w.py=py;p.px=p.x;p.py=p.y;if(b.car.progress()>before)this.energy=Math.min(1,this.energy+dt*.015);}
  down(x,y){if(this.mode!=='run')return;const i=this.rects().findIndex(r=>x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom);if(i<0||!this.bays[i].car)return;
    if(this.armed&&this.energy>=1){
      const b=this.bays[i],r=this.rects()[i];
      const aimX=(x-r.cx)/r.scale,aimY=(y-r.cy)/r.scale;
      this.recordManualWash(b,aimX,aimY,()=>b.car.water(aimX,aimY,55/r.scale,1,8));
      this.energy=0;this.armed=false;this.paintHud();return;
    }
    this.pointer={bay:i,x,y,px:x,py:y};
  }
  move(x,y){if(this.pointer){this.pointer.x=x;this.pointer.y=y;}}
  up(){this.pointer=null;}
  rects(){const W=this.game.W,H=this.game.H,top=250,bottom=H-175,width=(W-42)/2;return [0,1].map(i=>{const b=this.bays[i],left=14+i*(width+14),height=Math.max(140,bottom-top);const scale=Math.min((width-10)/(b?.model?.cw||270),height/(b?.model?.ch||510));return{left,right:left+width,top,bottom,cx:left+width/2,cy:top+height/2,scale};});}
  paintHud(){if(!this.running)return;this.root.querySelector('.sr-hud').innerHTML=`<div><small>第 ${this.index+1} 关 · ${this.mission.name}</small>${this.button('pause','','Ⅱ','sr-pause')}</div><h2>已完成 ${this.served} / ${this.mission.goal} 单 <span>${Math.max(0,Math.ceil(this.mission.duration-this.time))}s</span></h2><p>${this.time>=this.mission.duration?'停止进车 · 最多 25 秒收尾':this.wave?'车队已进店，稳住工位周转':`车队将在 ${Math.max(0,Math.ceil(this.mission.duration*.55-this.time))} 秒后到店`} · 流失 ${this.lost} · ¥${this.income}</p>`;
    this.bays.forEach((b,i)=>{const el=this.root.querySelectorAll('.sr-station')[i];el.querySelector('img').src=avatarURL(b.worker.def.species,b.worker.def.color,'happy',80);el.querySelector('[data-worker]').textContent=`${i+1}号 · ${b.worker.def.name}`;el.querySelector('[data-work]').textContent=b.change>0?'交接中…':b.car?`${{water:'冲洗',foam:'泡沫软化',scraper:'刮除'}[b.worker.tool]||'清洗'} · ${Math.floor(b.car.progress()*100)}%`:'准备接待下一辆';el.querySelector('[data-progress]').style.width=`${b.car?b.car.progress()*100:0}%`;});
    this.root.querySelector('.sr-queue').innerHTML=`<span>等候 ${this.queue.length}/4</span>${this.queue.map(c=>this.button('queue',c.id,`🚗${Math.ceil(c.wait)}s`,c.id===this.selected?'chosen':'')).join('')}`;
    const skill=this.root.querySelector('[data-sr=skill]');skill.textContent=this.armed?'点车身释放强冲':`⚡ 强冲 ${Math.floor(this.energy*100)}%`;skill.classList.toggle('chosen',this.armed);
    this.root.querySelector('.sr-cards').textContent=BOOSTS.filter(c=>this.cards[c.id]).map(c=>`${c.icon}${this.cards[c.id]}`).join(' ')||'按订单与营业进度三选一';
  }
  finish(resultContent){this.running=false;this.pointer=null;this.mode='result';const win=this.served>=this.mission.goal;this.save.coins+=this.income;if(win)this.save.cleared=Math.max(this.save.cleared,this.index+1);store.save();this.panel(resultContent??`<small>${this.mission.person}的回信</small><h2>${win?'谢谢你们，接住了这份托付':'这班辛苦了，调整后再试试'}</h2><p>${win?this.mission.award+'。街坊开始记住这家店了。':'已完成的营业收入保留。可以换一套员工、亲自支援厚泥，或建设咖啡角缓解等待。'}</p><p>完成 ${this.served} 单 · 流失 ${this.lost} 单 · 收入 ¥${this.income}</p><p>${BOOSTS.filter(c=>this.cards[c.id]).map(c=>`${c.icon}${c.name}`).join('、')}</p>${this.button('home','','回店，准备下一班','primary')}`);}
  render(ctx){const{W,H}=this.game;if(!this.garageLayer){ctx.fillStyle='#edf2e8';ctx.fillRect(0,0,W,H);}if(!this.running&&this.mode!=='result')return;for(const[i,r]of this.rects().entries()){if(r.right<0)continue;if(!this.garageLayer){ctx.fillStyle='#d5e6e2';ctx.fillRect(r.left,r.top,r.right-r.left,r.bottom-r.top);}const b=this.bays[i];if(b.car){ctx.save();ctx.beginPath();ctx.rect(r.left,r.top,r.right-r.left,r.bottom-r.top);ctx.clip();ctx.translate(r.cx,r.cy);ctx.scale(r.scale,r.scale);b.car.render(ctx,this.time,'idle');ctx.restore();
      if(!b.worker||this.garageLayer)continue;const wx=r.cx+b.worker.x*r.scale,wy=r.cy+b.worker.y*r.scale;ctx.strokeStyle=b.worker.tool==='foam'?'#f2a8c5':'#67c2ee';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(wx+18,wy+32);ctx.lineTo(wx,wy);ctx.stroke();ctx.beginPath();ctx.arc(wx,wy,12+Math.sin(this.time*12)*2,0,Math.PI*2);ctx.stroke();for(let j=0;j<5;j++){const a=this.time*6+j*1.3;ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(wx+Math.cos(a)*18,wy+Math.sin(a)*14,2,0,Math.PI*2);ctx.fill();}}}if(this.pointer){ctx.strokeStyle='#49bde5';ctx.lineWidth=4;ctx.beginPath();ctx.arc(this.pointer.x,this.pointer.y,23,0,Math.PI*2);ctx.stroke();}}
}
