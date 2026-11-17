import {TRAINING_COSTS,RETURN_STAMINA,trainingLevel,crewStats,crewMetrics} from './crew-rules.js';
import {FACILITIES,facilityLevel,facilityValue,MAINTENANCE} from './shop-rules.js';
import {StaffRogue,Colleague,CREW,SHIFTS} from './staff-rogue.js';
import {BAY_EXTENSION,SHOP_TIERS,starTargets,HIRE_COST,mergeCandidates,mergeUnits} from './expansion-rules.js';
import {sound} from './audio.js';
import {store} from './save.js';
import {drawGarage,garageGeometry,customerPaint,drawLobby,drawLevelMap} from './garage-art.js';
import {Rng} from './util.js';
import './staff-expansion.css';
import {crewRadar} from './crew-radar.js';
import {isSpecialOrder,replayModifier,specialInterval,REPLAY_MODIFIERS} from './run-rules.js';

const FACILITY_ICONS={cafe:'☕',pump:'💧',workshop:'🔧',lounge:'🛋️'};
const LEVEL_STOPS = [[27,77],[72,48],[36,20]];

export class ExpandingStaffRogue extends StaffRogue {
  get tier(){return SHOP_TIERS[this.save.shopTier||0];}
  get marketer(){return this.units?.find(u=>u.uid===this.marketingUnit&&!u.resting);}
  get pumpBonus(){return this.facilityBonus('pump');}
  facilityBonus(id){return facilityValue(id,facilityLevel(this.save,id));}
  facilityFlags(){return Object.fromEntries(Object.keys(FACILITIES).map(id=>[id,this.facilityBonus(id)>0]));}
  orderWear(){return MAINTENANCE.wearPerOrder*(1-this.facilityBonus('workshop')/100);}
  addWear(bay){bay.wear=Math.min(MAINTENANCE.maxWear,(bay.wear||0)+this.orderWear());}
  get marketingRate(){
    const unit=this.marketer;
    return unit?this.unitStats(unit).marketing/100:0;
  }
  home(){this.showHomePage('lobby');}
  showHomePage(page){
    this.mode='home';
    this.homePage=page;
    const titles={shop:'店铺升级',crew:'员工安排',levels:'社区关卡',challenge:'挑战营业'};
    if(page!=='lobby'){
      const content=page==='shop'?this.shopPage():page==='crew'?this.crewPage():page==='challenge'?this.challengePage():this.levelsPage();
      this.root.innerHTML=`<div class="sr-scroll lobby-sub ${page==='shop'?'shop-screen':''}"><header>${this.button('homePage','lobby','‹ 返回大厅')}${page==='levels'?'':`<span>店铺资金 ¥${this.save.coins}</span>`}</header><h1>${titles[page]}</h1>${content}</div>`;
      if(page==='shop'){
        this.setShopButtonStates();
        drawLobby(this.root.querySelector('.shop-scene canvas'),this.save.shopTier||0,this.save.team,this.facilityBonus('cafe')>0,this.facilityFlags());
      }
      if(page==='levels')drawLevelMap(this.root.querySelector('.level-map canvas'),LEVEL_STOPS);
      return;
    }
    const index=Math.min(this.save.cleared,SHIFTS.length-1);
    const done=this.save.cleared>=SHIFTS.length;
    const mission=SHIFTS[index],target=starTargets(index);
    const tier=this.save.shopTier||0;
    const stars=this.save.bestStars?.[index]||0;
    const attempt=this.save.attempts?.[index]||0,modifier=replayModifier(attempt);
    this.root.innerHTML=`<div class="sr-scroll lobby-home">
      <header class="lobby-top"><h1>泡泡车行</h1><span>店铺资金 <b>¥${this.save.coins}</b></span></header>
      <section class="lobby-store" aria-label="${this.tier.name}">
        <canvas width="680" height="320" aria-hidden="true"></canvas>
        <div class="lobby-store-info"><small>店铺 Lv.${tier+1}</small><b>${this.tier.name}</b><span>开场 ${this.save.team.length} 工位 · 单班上限 ${this.tier.cap} 工位</span></div>
      </section>
      <section class="lobby-shift">
        <div class="lobby-shift-label"><small>${done?'主线已通关 · 自选挑战':`下一关 · 第 ${index+1} 关`}</small>${done?`<span aria-label="最佳 ${stars} 星">${'★'.repeat(stars)}${'☆'.repeat(3-stars)}</span>`:''}</div>
        <h2>${mission.name}</h2>
        <small>${180+index*30} 秒 · ${target.orders} 单</small>
        <p class="lobby-modifier">${done?'三种挑战 · 独立星级':attempt?`重玩 · ${modifier.name}`:'精洗订单 · 顺序冲洗光圈'}</p>
        ${done?this.button('homePage','challenge','选择挑战','primary'):this.button('begin',index,'开始营业','primary')}
      </section>
      <nav class="lobby-nav" aria-label="营业大厅导航">
        ${this.button('homePage','levels',`<b>关卡</b><small>${this.save.cleared}/${SHIFTS.length} 已通关</small>`)}
        ${this.button('homePage','shop','<b>店铺</b><small>升级与设施</small>')}
        ${this.button('homePage','crew','<b>员工</b><small>阵容与培训</small>')}
      </nav>
    </div>`;
    drawLobby(this.root.querySelector('canvas'),tier,this.save.team,this.facilityBonus('cafe')>0,this.facilityFlags());
  }
  challengePage(){
    return `<section class="challenge-list">${REPLAY_MODIFIERS.map(modifier=>{
      const best=this.save.challengeStars?.[modifier.id]||0;
      return this.button('challenge',modifier.id,
        `<b>${modifier.name}</b><small>${modifier.desc}</small><span aria-label="最佳 ${best} 星">${'★'.repeat(best)}${'☆'.repeat(3-best)}</span>`);
    }).join('')}</section>`;
  }
  levelsPage(){
    const cleared=this.save.cleared;
    const next=Math.min(cleared,SHIFTS.length-1);
    const stops=SHIFTS.map((mission,index)=>{
      const [x,y]=LEVEL_STOPS[index];
      const locked=index>cleared, stars=this.save.bestStars?.[index]||0;
      const modifier=replayModifier(this.save.attempts?.[index]||0);
      const state=locked?'未解锁':index<cleared?`已通关，${stars} 星，下场 ${modifier.name}`:'可挑战';
      return `<div class="level-stop ${index===next?'level-next':''}" style="--stop-x:${x}%;--stop-y:${y}%">
        <button data-sr="begin" data-arg="${index}" aria-label="第 ${index+1} 关 ${mission.name}，${state}" ${locked?'disabled':''}>
          ${locked?'<i class="level-lock" aria-hidden="true"></i>':index+1}
        </button>
        <small>${mission.name}${(this.save.attempts?.[index]||0)?` · ${modifier.name}`:''}</small>
        ${index<cleared?`<span class="level-stars" aria-hidden="true">${'★'.repeat(stars)}${'☆'.repeat(3-stars)}</span>`:''}
      </div>`;
    }).join('');
    return `<section class="level-map" aria-label="关卡路线"><canvas width="600" height="690" aria-hidden="true"></canvas>${stops}</section>`;
  }
  unitStats(unit){
    return crewStats(unit.id,trainingLevel(this.save,unit.id),unit.stars||1);
  }
  statChart(unit,nextTraining){
    const level=trainingLevel(this.save,unit.id),lounge=this.facilityBonus('lounge');
    const current=crewMetrics(this.unitStats(unit),lounge);
    const preview=nextTraining==null?null:crewMetrics(crewStats(unit.id,nextTraining,unit.stars||1),lounge);
    return crewRadar(current,preview);
  }
  crewPage(){
    return `<p class="crew-intro">选两位开场员工。培训永久生效。</p><div class="crew-profiles">${CREW.map(c=>{
      const index=this.save.team.indexOf(c.id),level=trainingLevel(this.save,c.id),cost=TRAINING_COSTS[level];
      return `<article class="crew-profile"><header>${this.avatar(c.id)}<div><h2>${c.name} <span>Lv.${level+1}</span></h2><small>${c.desc}</small></div><span>${index>=0?`${index+1}号工位`:'未出场'}</span></header>
      ${this.statChart(c,cost==null?null:level+1)}
      <div class="crew-actions">${this.save.team.map((_,slot)=>slot===index?'':this.button('team',`${c.id}:${slot}`,`换到${slot+1}号工位`)).join('')}
      <button data-sr="train" data-arg="${c.id}" ${cost==null||this.save.coins<cost?'disabled':''}>${cost==null?'培训满级':`培训 ¥${cost}`}</button></div>
      ${cost!=null&&this.save.coins<cost?`<small>还差 ¥${cost-this.save.coins}</small>`:''}</article>`;
    }).join('')}</div>`;
  }
  shopPage(){
    const tier=this.save.shopTier||0,next=SHOP_TIERS[tier+1];
    const gate=!next?'已满级':this.save.cleared<next.clears?`通关第 ${next.clears} 关解锁`:this.save.coins<next.cost?`还差 ¥${next.cost-this.save.coins}`:'';
    const tiers=SHOP_TIERS.map(({cap,name},index)=>`<li class="${index<=tier?'reached':''}" ${index===tier?'aria-current="step"':''} aria-label="${name}，最多 ${cap} 工位">
      <span>Lv.${index+1}</span><b>${cap}</b><small>工位上限</small></li>`).join('');
    return `<section class="shop-overview" aria-label="店铺进度">
      <div class="shop-scene">
        <canvas width="680" height="320" aria-hidden="true"></canvas>
        <div class="lobby-store-info"><small>店铺 Lv.${tier+1}</small><b>${this.tier.name}</b></div>
      </div>
      <ol class="shop-tier-track">${tiers}</ol>
      <div class="shop-tier-action"><small>${gate}</small>${next?this.button('renovate','',`扩店 ¥${next.cost}`,'primary'):''}</div>
    </section>
    <section class="shop-facilities" aria-label="永久设施"><h2>设施</h2><div class="shop-facility-grid">${Object.entries(FACILITIES).map(([id,def])=>{
      const level=facilityLevel(this.save,id),upgrade=def.levels[level];
      const reason=!upgrade?'':tier<upgrade.tier?`店铺 ${upgrade.tier+1} 级解锁`:this.save.coins<upgrade.cost?`还差 ¥${upgrade.cost-this.save.coins}`:'';
      const progress=def.levels.map((_,index)=>`<i class="${index<level?'filled':index===level?'upcoming':''}"></i>`).join('');
      const value=facilityValue(id,level);
      return `<article class="facility-card facility-${id}"><header><span class="facility-icon" aria-hidden="true">${FACILITY_ICONS[id]}</span><b>${def.name}</b></header>
        <div class="facility-track" role="img" aria-label="当前等级 ${level}，最高 3">${progress}</div>
        <small>${def.effect}</small><div class="facility-value"><b>+${value}${def.unit}</b>${upgrade?`<strong>→ +${upgrade.value}${def.unit}</strong>`:''}</div>
        <footer>${this.button('facility',id,upgrade?`升级 ¥${upgrade.cost}`:'已满级')}${reason?`<small>${reason}</small>`:''}</footer>
      </article>`;
    }).join('')}</div></section>`;
  }
  setShopButtonStates(){
    const next=SHOP_TIERS[(this.save.shopTier||0)+1];
    if(next)this.root.querySelector('[data-sr=renovate]').disabled=this.save.coins<next.cost||this.save.cleared<next.clears;
    this.root.querySelectorAll('[data-sr=facility]').forEach(button=>{
      const id=button.dataset.arg,upgrade=FACILITIES[id].levels[facilityLevel(this.save,id)];
      button.disabled=!upgrade||(this.save.shopTier||0)<upgrade.tier||this.save.coins<upgrade.cost;
    });
  }
  begin(index,challenge=null){
    this.attempt=this.save.attempts?.[index]||0;this.challenge=challenge;this.modifier=challenge||replayModifier(this.attempt);
    this.simulationScale=.55;this.units=null;this.lastSlots='';this.buttonsKey='';super.begin(index);
    this.rng=new Rng(this.mission.seed+this.attempt*7919);
    this.mission={...this.mission,duration:180+index*30,goal:22+index*8,gap:6,mud:this.mission.mud+this.modifier.mud};
    this.playerWasher=new Colleague({id:'player',tools:['water','foam','scraper']},this);
    this.root.querySelector('.sr-controls>small').textContent='精洗 · 按顺序冲洗光圈';
    this.shiftStats={peakQueue:0,reliefs:0,unstaffedSeconds:0,services:0,serviceSpend:0,manualOrders:0,specialTotal:0,specialCompleted:0,specialBonus:0};
    this.queueAlertAt=-Infinity;this.staffMessage='选 3 位同星员工';this.managementUnit=null;
    this.marketingUnit=null;this.departures=[];this.impatient=0;this.bank=90;this.queueCapacity=8;this.page=0;this.unitSerial=2;this.mergeSelection=[];this.newUnit=null;
    this.shopRng=new Rng((this.mission.seed+this.attempt*7919)^4351);this.mergeRng=new Rng((this.mission.seed+this.attempt*7919)^8211);
    this.units=this.save.team.map((id,i)=>({uid:i+1,id,stars:1}));this.owned=[...new Set(this.save.team)];
    this.bays.forEach((b,i)=>{b.unit=this.units[i].uid;b.worker.unit=b.unit;});
    this.root.append(this.root.querySelector('.sr-queue'));
    this.root.querySelector('.sr-controls').insertAdjacentHTML('afterbegin',`<section class="se-roster" aria-label="营业员工"><div class="se-roster-actions">${this.button('hire','',`招聘 ¥${HIRE_COST}`)}<small role="status"></small>${this.button('merge','','合成 0/3')}</div><div class="se-roster-units"></div></section>`);
    for(const _bay of this.bays)this.arrive();
    if(index===0&&this.queue[1])this.queue[1].plan.poop=1;
    this.next=this.arrivalGap()*this.queue.length;
    this.lastSlots='';this.notice='当班结余不结转';this.paintHud();
  }
  reconcile(){
    const available=this.units.filter(unit=>!unit.resting&&unit.uid!==this.marketingUnit);
    const assigned=new Set();
    for(const bay of this.bays){
      const unit=available.find(unit=>unit.uid===bay.unit);
      if(!unit){
        bay.unit=null;
        bay.worker=null;
        continue;
      }
      this.seatWorker(bay,unit);
      assigned.add(unit.uid);
    }
    for(const bay of this.bays){
      if(bay.worker||bay.build)continue;
      const unit=available.find(unit=>!assigned.has(unit.uid));
      if(!unit)break;
      this.seatWorker(bay,unit);
      assigned.add(unit.uid);
    }
  }
  seatWorker(bay,unit){
    if(bay.worker?.unit===unit.uid)return;
    bay.unit=unit.uid;
    bay.worker=new Colleague(CREW.find(member=>member.id===unit.id),this);
    bay.worker.unit=unit.uid;
    bay.worker.stars=unit.stars;
    bay.change=2;
  }
  manage(section='equipment'){
    this.mode='manage';this.managementSection=section;this.pointer=null;this.managementUnit=null;
    this.managementPanel();
  }
  managementPanel(){
    const scroll=this.overlay?.querySelector('.sr-panel')?.scrollTop||0;
    this.overlay?.remove();
    const staffing=this.managementSection==='staff';
    const body=staffing?'<div class="se-units"></div>':'<div class="se-equipment"></div>';
    this.panel(`<small>营业已暂停</small><h2>${staffing?'员工排班':'工位与设备'}</h2><p>当班 ¥${this.bank} · 工位 ${this.bays.length}/${this.tier.cap}</p>${body}<p>${this.notice||''}</p>${this.button('manageClose','','继续营业','primary')}`);
    if(staffing)this.staffingPanel();
    else this.equipmentPanel();
    this.overlay.querySelector('.sr-panel').scrollTop=scroll;
  }
  staffingPanel(){
    const candidate=this.units.find(u=>u.uid===this.managementUnit);
    this.overlay.querySelector('.se-units').innerHTML=this.units.map(u=>this.button('manageUnit',u.uid,`${this.avatar(u.id)}<b>${CREW.find(c=>c.id===u.id).name} ${'★'.repeat(u.stars)}</b><small>${this.unitStatus(u)} · 体力 ${Math.floor(u.stamina??100)}%</small>`,u.uid===this.managementUnit?'chosen':'')).join('');
    const rate=candidate?this.unitStats(candidate).marketing:0;
    const marketing=candidate&&!candidate.resting&&candidate.uid!==this.marketingUnit?this.button('market',candidate.uid,`去揽客 +${Math.round(rate)}% 来车`):'';
    if(candidate){
      const hasBay=this.bays.some(bay=>bay.unit===candidate.uid);
      const assignments=candidate.resting?'':`<div class="crew-assign">${this.bays.map((bay,i)=>{
        if(bay.build||bay.unit===candidate.uid)return '';
        const occupied=bay.worker?.def.name;
        return this.button('assignUnit',i,`去 ${i+1} 号工位${occupied?` · ${hasBay?'和':'替换'}${occupied}${hasBay?'互换':''}`:''}`);
      }).join('')}</div>`;
      this.overlay.querySelector('.se-units').insertAdjacentHTML('afterend',`<section class="crew-profile crew-active-profile"><b>${CREW.find(c=>c.id===candidate.id).name} ${'★'.repeat(candidate.stars)}</b>${this.statChart(candidate)}${assignments}</section>`);
    }
    this.overlay.querySelector(candidate?'.crew-active-profile':'.se-units').insertAdjacentHTML('afterend',`<div class="se-toolbar se-marketing">${this.marketingUnit?this.button('market',0,'召回揽客员工'):''}${marketing}${!candidate?'<small>点头像安排岗位</small>':''}${candidate&&!candidate.resting&&(candidate.stamina??100)<95?this.button('rest',candidate.uid,'休息至满体力'):''}</div>`);
  }
  equipmentPanel(){
    const e=this.bays.length<this.tier.cap?BAY_EXTENSION[this.bays.length]:null;
    const wave=this.wavePlan()[this.wave];
    const waveText=wave?`下一波 ${wave.size} 辆 · ${Math.max(0,Math.ceil(this.mission.duration*wave.at-this.time))} 秒后`:'车队已到齐';
    const staffed=this.bays.filter(b=>b.worker&&!b.build&&!b.serviceLeft);
    const idle=staffed.filter(b=>!b.car&&!b.serviceQueued).length;
    this.overlay.querySelector('.se-equipment').innerHTML=`<p class="equipment-forecast">${waveText} · 排队 ${this.queue.length} · 空闲 ${idle}</p><div class="se-toolbar">${this.button('expand','',e?`扩建 ¥${e.cost} · ${this.served}/${e.served}单`:'已达店铺上限')}</div><div class="se-bays">${this.bays.map((b,i)=>this.button('upgrade',i,`${i+1}号 · ${b.build?'施工中':b.level===3?'满级':`Lv.${b.level||1} → ${(b.level||1)+1} · ¥${this.upgradeCost(b)}`}`)).join('')}</div>`;
    this.overlay.querySelector('.se-bays').insertAdjacentHTML('afterend',`<section class="shop-maintenance" aria-label="设备维护"><h3>设备维护</h3><small>洗完再保养 · 停机 ${MAINTENANCE.seconds} 秒</small>${this.bays.map((bay,i)=>{
      const wear=Math.round((bay.wear||0)*100);
      const status=bay.serviceLeft?`保养中 · ${Math.ceil(bay.serviceLeft)} 秒`:bay.serviceQueued?'已预约 · 洗完开工':bay.build?'施工中':(bay.wear||0)>=MAINTENANCE.critical?'磨损严重':(bay.wear||0)>=MAINTENANCE.due?'建议保养':'运转正常';
      const shortage=!bay.build&&!bay.serviceQueued&&!bay.serviceLeft&&(bay.wear||0)>=MAINTENANCE.due&&this.bank<MAINTENANCE.cost;
      const condition=100-wear, health=(bay.wear||0)>=MAINTENANCE.critical?'critical':(bay.wear||0)>=MAINTENANCE.due?'worn':'ready';
      const control=bay.serviceQueued?this.button('cancelService',i,'取消预约'):this.button('service',i,`保养 ¥${MAINTENANCE.cost}`);
      return `<article><div><b>${i+1}号 · 设备 ${condition}%</b><meter class="shop-condition ${health}" min="0" max="100" value="${condition}" aria-label="${i+1} 号设备状态"></meter><small>${status}${!bay.build?` · 冲洗 ${condition}%`:''}${wear>=15&&!bay.serviceLeft?` → 100%（提速 ${Math.round(10000/condition-100)}%）`:''}${shortage?' · 当班资金不足':''}</small></div>${control}</article>`;
    }).join('')}</section>`);
    this.overlay.querySelectorAll('[data-sr=service]').forEach(button=>{
      button.disabled=!this.canService(this.bays[Number(button.dataset.arg)]);
    });
    this.overlay.querySelectorAll('[data-sr=upgrade]').forEach((button,i)=>{
      const b=this.bays[i];
      button.disabled=!!b.build||!!b.serviceLeft||!!b.serviceQueued||!!b.car||(b.level||1)>=3||this.bank<this.upgradeCost(b);
      if(b.car)button.textContent=`${i+1}号 · 洗完后可装修`;
    });
    this.overlay.querySelector('[data-sr=expand]').disabled=!e||this.bank<e.cost||this.served<e.served;
  }
  action(a,arg){
    const hasCleared=this.save.cleared>=SHIFTS.length;
    if(a==='challenge'&&this.mode==='home'&&this.homePage==='challenge'&&hasCleared){
      const modifier=REPLAY_MODIFIERS.find(item=>item.id===arg);
      if(modifier)this.begin(SHIFTS.length-1,modifier);
      return;
    }
    if(a==='homePage'&&arg==='challenge'&&!hasCleared)return;
    if(a==='homePage'&&this.mode==='home'&&['lobby','shop','crew','levels','challenge'].includes(arg)){
      this.showHomePage(arg);
      this.root.querySelector('h1')?.setAttribute('tabindex','-1');
      this.root.querySelector('h1')?.focus({preventScroll:true});
      return;
    }
    if((a==='team'||a==='train')&&this.mode==='home'&&this.homePage==='crew'){
      const [id,destination]=arg.split(':');
      if(!CREW.some(c=>c.id===id))return;
      if(a==='team'){
        if(destination!=='0'&&destination!=='1')return;
        const slot=Number(destination),from=this.save.team.indexOf(id);
        if(from===slot)return;
        if(from>=0)this.save.team[from]=this.save.team[slot];
        this.save.team[slot]=id;
      }else{
        const level=trainingLevel(this.save,arg),cost=TRAINING_COSTS[level];
        if(cost==null||this.save.coins<cost)return;
        this.save.coins-=cost;this.save.training[arg]=level+1;
      }
      const scroll=this.root.querySelector('.lobby-sub').scrollTop;
      store.save();this.showHomePage('crew');
      this.root.querySelector('.lobby-sub').scrollTop=scroll;
      return;
    }

    if(a==='cafe'||a==='pump'||a==='facility'){
      const id=a==='facility'?arg:a;
      if(this.mode==='home'&&Object.hasOwn(FACILITIES,id)){
        const level=facilityLevel(this.save,id);
        const next=FACILITIES[id].levels[level];
        if(next&&(this.save.shopTier||0)>=next.tier&&this.save.coins>=next.cost){
          this.save.coins-=next.cost;
          (this.save.facilities||={})[id]=level+1;
          store.save();sound.milestone();this.showHomePage('shop');
        }
      }
      return;
    }
    if(a==='rest'&&this.mode==='manage'){
      const u=this.units.find(u=>u.uid===Number(arg));
      if(u&&!u.resting&&(u.stamina??100)<95){
        u.resting=true;u.restUntil=100;
        if(this.marketingUnit===u.uid)this.marketingUnit=null;
        this.notice='休息到满体力后，自动补空位。';this.reconcile();
      }else this.notice='员工体力充足，可以继续工作。';
      this.managementPanel();return;
    }
    if((a==='service'||a==='cancelService')&&this.mode==='manage'){
      const bay=this.bays[Number(arg)];
      if(a==='cancelService'&&bay?.serviceQueued){
        this.bank+=MAINTENANCE.cost;bay.serviceQueued=false;
        this.shiftStats.serviceSpend-=MAINTENANCE.cost;
        this.notice='已取消预约并退回当班资金。';
      }else if(a==='service'&&this.canService(bay)){
        this.bank-=MAINTENANCE.cost;
        this.shiftStats.serviceSpend+=MAINTENANCE.cost;
        bay.serviceQueued=true;
        this.notice=bay.car?'已预约，当前车辆洗完后开始。':'恢复营业后开始保养。';
      }
      this.managementPanel();return;
    }
    if(a==='renovate'&&this.mode==='home'){
      const level=(this.save.shopTier||0)+1,next=SHOP_TIERS[level];
      if(next&&this.save.coins>=next.cost&&this.save.cleared>=next.clears){
        this.save.coins-=next.cost;this.save.shopTier=level;store.save();this.showHomePage('shop');
      }
      return;
    }
    if(a==='market'&&this.mode==='manage'){
      const uid=Number(arg);
      if(uid===0||this.units.some(u=>u.uid===uid&&!u.resting)){
        this.marketingUnit=uid||null;this.managementUnit=null;this.reconcile();this.managementPanel();
        this.next=Math.min(this.next,this.arrivalGap());
      }
      return;
    }
    if(a==='upgrade'&&this.mode==='manage'){
      const b=this.bays[Number(arg)];
      if(b&&!b.car&&!b.build&&!b.serviceQueued&&!b.serviceLeft&&(b.level||1)<3&&this.bank>=this.upgradeCost(b)){
        this.bank-=this.upgradeCost(b);b.build=5;b.level=(b.level||1)+1;
      }
      this.managementPanel();return;
    }
    if((a==='manage'||a==='staffing')&&this.mode==='run'){this.manage(a==='staffing'?'staff':'equipment');return;}
    if(a==='manageClose'&&this.mode==='manage'){this.overlay.remove();this.mode='run';this.paintHud();return;}
    if(a==='page'&&this.mode==='run'&&Number.isInteger(+arg)&&+arg>=0&&+arg<Math.ceil(this.bays.length/4)){this.page=+arg;this.pointer=null;this.lastSlots='';this.paintHud();return;}
    if(a==='assignUnit'&&this.mode==='manage'){
      const unit=this.units.find(u=>u.uid===this.managementUnit&&!u.resting);
      const target=this.bays[Number(arg)];
      if(unit&&target&&!target.build&&target.unit!==unit.uid){
        const from=this.bays.find(b=>b.unit===unit.uid);
        if(from)from.unit=target.unit;
        target.unit=unit.uid;
        if(this.marketingUnit===unit.uid)this.marketingUnit=null;
        this.reconcile();
        this.notice=`${CREW.find(c=>c.id===unit.id).name}去 ${Number(arg)+1} 号工位 · 交接 2 秒`;
      }
      this.managementPanel();return;
    }
    if(a==='manageUnit'&&this.mode==='manage'){
      this.managementUnit=Number(arg);
      this.managementPanel();return;
    }
    if(a==='selectUnit'&&this.mode==='run'){
      const id=Number(arg),unit=this.units.find(u=>u.uid===id);
      if(!unit||unit.stars===3)return;
      if(this.mergeSelection.includes(id))this.mergeSelection=this.mergeSelection.filter(x=>x!==id);
      else if(this.mergeSelection.length<3){
        const first=this.units.find(u=>u.uid===this.mergeSelection[0]);
        if(first&&first.stars!==unit.stars){
          this.staffMessage=`请选 ${first.stars} 星员工`;
          this.paintRoster();return;
        }
        this.mergeSelection.push(id);
      }
      this.newUnit=null;this.staffMessage='选 3 位同星员工';
      this.paintRoster();return;
    }
    if(a==='hire'&&this.mode==='run'&&this.bank>=HIRE_COST&&this.units.length<16){
      this.bank-=HIRE_COST;
      const id=CREW[this.shopRng.int(0,CREW.length-1)].id;
      this.units.push({uid:++this.unitSerial,id,stars:1});
      if(!this.owned.includes(id))this.owned.push(id);
      this.reconcile();
      this.showNewUnit(this.units.at(-1),'新员工');
      this.paintHud();return;
    }
    if(a==='expand'&&this.mode==='manage'){const e=this.bays.length<this.tier.cap?BAY_EXTENSION[this.bays.length]:null;if(e&&this.bank>=e.cost&&this.served>=e.served){this.bank-=e.cost;this.bays.push({car:null,worker:null,unit:null,change:0,turn:0,level:1,build:5});this.page=Math.floor((this.bays.length-1)/4);this.notice=`第 ${this.bays.length} 工位开始施工，继续营业后 5 秒完工。`;this.lastSlots='';}this.managementPanel();return;}
    if(a==='merge'&&this.mode==='run'){
      const merged=mergeUnits(this.units,this.mergeSelection,this.owned,()=>this.mergeRng.next(),this.unitSerial+1);
      if(merged){
        this.unitSerial++;this.units=merged.units;
        if(!this.units.some(u=>u.uid===this.marketingUnit))this.marketingUnit=null;
        this.mergeSelection=[];this.reconcile();
        this.showNewUnit(merged.result,'合成成功');
        sound.milestone();
      }
      this.paintHud();return;
    }

    super.action(a,arg);
  }
  canService(bay){
    return !!bay&&!bay.build&&!bay.serviceQueued&&!bay.serviceLeft
      &&(bay.wear||0)>=MAINTENANCE.due&&this.bank>=MAINTENANCE.cost;
  }
  updateMaintenance(bay,dt){
    if(bay.serviceQueued&&!bay.car){
      bay.serviceQueued=false;
      bay.serviceLeft=MAINTENANCE.seconds;
    }
    if(!bay.serviceLeft)return;
    bay.serviceLeft=Math.max(0,bay.serviceLeft-dt);
    bay.turn=Math.max(bay.turn,bay.serviceLeft+dt);
    if(!bay.serviceLeft){
      bay.wear=0;bay.completedAt=this.time;
      this.shiftStats.services++;sound.milestone();
    }
  }
  upgradeCost(b){return (b.level||1)===1?55:95;}
  waveSize(){return 6+this.index;}
  wavePlan(){return [
    {at:.38,size:2+this.index+this.modifier.wave},
    {at:.72,size:4+this.index+this.modifier.wave},
  ];}
  arrive(){
    super.arrive();
    const customer=this.queue.at(-1);
    customer.patience=customer.wait;
    customer.entered=this.time;
    customer.special=isSpecialOrder(this.serial,specialInterval(this.modifier));
    if(customer.special){
      const number=this.shiftStats.specialTotal++;
      customer.reverse=number%2===1;
      customer.timed=customer.reverse;
    }
    this.shiftStats.peakQueue=Math.max(this.shiftStats.peakQueue,this.queue.length);
  }
  patience(){return 18+this.facilityBonus('cafe')+12*(this.cards.coffee||0)+this.modifier.patience;}
  leave(customer){
    super.leave(customer);
    this.impatient++;
    sound.grumble();
    if(this.selected===customer.id)this.selected=0;
    this.departures.push({customer,time:this.time});
  }
  arrivalGap(){
    const base=this.time<45?6.2:this.time<90?4.6:this.time<135?3.4:2.7;
    return base*this.modifier.arrivalScale/(1+this.marketingRate);
  }
  updateStamina(dt){
    let rotate=false;
    for(const u of this.units){
      const bay=this.bays.find(b=>b.unit===u.uid);
      const washing=bay?.car&&bay.change<=0;
      const marketing=u.uid===this.marketingUnit;
      const {drain,recovery}=this.unitStats(u);
      const change=u.resting?recovery*(1+this.facilityBonus('lounge')/100):washing?-drain:marketing?-drain*.43:bay?1.1:4;
      u.stamina=Math.max(0,Math.min(100,(u.stamina??100)+change*dt));
      if(!u.resting&&u.stamina===0){
        u.resting=true;u.restUntil=RETURN_STAMINA;rotate=true;
        if(bay)bay.reliefAt=this.time;
      }else if(u.resting&&u.stamina>=(u.restUntil||RETURN_STAMINA)){
        u.resting=false;rotate=true;
      }
    }
    if(rotate){
      const swaps=this.bays.filter(b=>b.reliefAt===this.time);
      this.reconcile();
      this.shiftStats.reliefs+=swaps.filter(b=>b.worker).length;
    }
  }
  carPaint(customer){return customerPaint(customer);}
  nextCustomerIndex(){
    const selected=this.queue.findIndex(c=>c.id===this.selected);
    if(selected>=0)return selected;
    const urgent=this.queue.reduce((index,c,i)=>c.wait<=4&&(index<0||c.wait<this.queue[index].wait)?i:index,-1);
    return Math.max(0,urgent);
  }
  queuePressure(){
    if(!this.queue.length||this.bays.some(b=>b.worker&&!b.car&&!b.build&&!b.serviceQueued&&!b.serviceLeft&&b.turn<=.25)){
      return {level:'calm',next:null};
    }
    const next=this.queue.reduce((soonest,c)=>c.wait<soonest.wait?c:soonest);
    const level=next.wait<=4?'urgent':next.wait<=8||this.queue.length>=6?'busy':'calm';
    return {level,next};
  }
  update(dt){
    if(this.mode!=='run')return;
    this.updateStamina(dt);
    if(this.bays.some(b=>b.car&&!b.worker))this.shiftStats.unstaffedSeconds+=dt;
    const before=this.income;
    this.mission.gap=this.arrivalGap();
    for(const b of this.bays){
      this.updateMaintenance(b,dt);
      if(!b.build)continue;
      b.build=Math.max(0,b.build-dt);
      b.turn=Math.max(b.turn,b.build+dt);
      if(!b.build){
        this.reconcile();b.completedAt=this.time;b.wear=0;sound.milestone();
      }
    }
    this.departures=this.departures.filter(d=>this.time-d.time<2.2);
    super.update(dt);
    if(this.mode!=='result')this.bank+=this.income-before;
    if(this.mode==='run'&&this.queuePressure().level==='urgent'&&this.time-this.queueAlertAt>=2){
      this.queueAlertAt=this.time;
      sound.clockTick(true);
    }
  }
  down(x,y){
    const index=this.rects().findIndex(r=>x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom);
    if(index>=0&&this.bays[index].age<.32)return;
    super.down(x,y);
  }
  support(b,dt){
    if(b.age<.32)return;
    const p=this.pointer,r=this.rects()[p.bay],washer=this.playerWasher;
    if(p.x<r.left||p.x>r.right||p.y<r.top||p.y>r.bottom){
      p.px=p.x;p.py=p.y;return;
    }
    washer.x=(p.x-r.cx)/r.scale;washer.y=(p.y-r.cy)/r.scale;
    washer.px=(Math.max(r.left,Math.min(r.right,p.px))-r.cx)/r.scale;
    washer.py=(Math.max(r.top,Math.min(r.bottom,p.py))-r.cy)/r.scale;
    washer.stationLevel=b.level||1;washer.equipmentWear=b.wear||0;
    const delta=this.recordManualWash(b,washer.x,washer.y,()=>washer.wash(b.car,this.simulationScale,dt));
    p.px=p.x;p.py=p.y;
    const after=b.car.progress(),before=after-delta;
    if(delta<=0)return;
    this.energy=Math.min(1,this.energy+dt*.015);
    const step=Math.min(3,Math.floor(after*4));
    const milestone=step>Math.floor(before*4)?step*25:0;
    if(milestone){
      b.cleanMilestone={order:b.customer.id,at:this.time,value:milestone};
      sound.ding(step-1);
    }
    if(!b.cleanImpact||this.time-b.cleanImpact.at>=.075){
      b.cleanImpact={order:b.customer.id,at:this.time,x:washer.x,y:washer.y,tool:washer.tool};
      if(!milestone&&washer.tool==='water')sound.jetHit(Math.min(1,delta*55));
    }
  }
  finish(){
    const gross=this.income, target=starTargets(this.index);
    const rate=this.served/Math.max(1,this.served+this.lost+this.queue.length+this.bays.filter(b=>b.car).length);
    const stars=this.served<target.orders?0:1+Number(gross>=target.gross)+Number(gross>=target.gross&&rate>=target.retention);
    for(const bay of this.bays){
      if(!bay.serviceQueued)continue;
      bay.serviceQueued=false;
      this.bank+=MAINTENANCE.cost;
      this.shiftStats.serviceSpend-=MAINTENANCE.cost;
    }
    if(stars===3)sound.fanfare();
    (this.save.attempts||={})[this.index]=Math.max(this.save.attempts[this.index]||0,this.attempt+1);
    if(this.challenge){
      const scores=this.save.challengeStars||={};
      scores[this.challenge.id]=Math.max(stars,scores[this.challenge.id]||0);
    }else{
      const scores=this.save.bestStars||={};
      scores[this.index]=Math.max(stars,scores[this.index]||0);
    }
    this.income=Math.floor(gross*.3);
    super.finish(this.resultCard(stars,gross,rate,target));
  }
  resultCard(stars,gross,rate,target){
    const metrics=[
      {label:'完成订单',value:this.served,goal:target.orders,format:n=>`${n} 单`},
      {label:'营业额',value:gross,goal:target.gross,format:n=>`¥${n}`},
      {label:'接单率',value:Math.floor(rate*100),goal:Math.round(target.retention*100),format:n=>`${n}%`},
    ];
    const {peakQueue,reliefs,unstaffedSeconds,services,serviceSpend,manualOrders,specialTotal,specialCompleted,specialBonus}=this.shiftStats;
    const details=[
      ['精洗达标',`${specialCompleted}/${specialTotal} · 额外 ¥${specialBonus}`],['手洗支援',`${manualOrders} 辆`],
      ['排队峰值',`${peakQueue} 辆`],['等不及离开',`${this.impatient} 辆`],
      ['入口满位',`${this.lost-this.impatient} 辆`],['替班接手',`${reliefs} 次`],
      ['有车空岗',`${Math.round(unstaffedSeconds)} 秒`],['可用工位',`${this.bays.filter(b=>!b.build).length} 个`],
      ['保养完成',`${services} 次`],['维护支出',`¥${serviceSpend}`],
      ['当班结余',`¥${this.bank} · 不结转`],
    ];
    return `<section class="se-result">
      <header class="se-result-head"><small>${this.mission.name}${this.attempt||this.challenge?` · ${this.modifier.name}`:''}</small><h2>${stars?'营业完成':'未达目标'}</h2>
        <div class="se-result-stars" role="img" aria-label="${stars} 星，共 3 星">${[1,2,3].map(rank=>`<span class="${rank<=stars?'earned':''}" aria-hidden="true">${rank<=stars?'★':'☆'}</span>`).join('')}</div>
      </header>
      <div class="se-result-metrics">${metrics.map(({label,value,goal,format})=>`<div class="se-result-metric ${value>=goal?'reached':''}">
        <div><b>${label}</b><strong>${format(value)}</strong></div>
        <progress aria-label="${label}目标进度" max="${goal}" value="${Math.min(value,goal)}"></progress>
        <small><span>目标 ${format(goal)}</span>${value>=goal?'<span>✓ 达标</span>':''}</small>
      </div>`).join('')}</div>
      <div class="se-result-summary">
        <div><small>存入店铺</small><b>+¥${this.income}</b></div>
        <div><small>流失订单</small><b>${this.lost} 单</b></div>
      </div>
      <details><summary>营业明细</summary><dl>${details.map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl></details>
      ${this.button('home','','返回店铺','primary')}
    </section>`;
  }
  rects(){return garageGeometry(this.game,this.bays||[],this.page||0).rects;}
  render(ctx){
    drawGarage(ctx,this);
  }
  unitStatus(u){
    if(u.resting)return '休息';
    if(u.uid===this.marketingUnit)return '揽客中';
    const bay=this.bays.findIndex(b=>b.unit===u.uid);
    return bay<0?'待上岗':`${bay+1}号工位`;
  }
  showNewUnit(unit,verb){
    this.newUnit=unit.uid;
    const name=CREW.find(c=>c.id===unit.id).name;
    this.staffMessage=`${verb} · ${name} ${'★'.repeat(unit.stars)}\n${this.unitStatus(unit)}`;
  }
  paintRoster(){
    const panel=this.root.querySelector('.se-roster');
    const units=panel.querySelector('.se-roster-units');
    const recipe=mergeCandidates(this.units,this.mergeSelection);
    const hire=panel.querySelector('[data-sr=hire]');
    const merge=panel.querySelector('[data-sr=merge]');
    const status=panel.querySelector('small');
    const pool=this.owned.map(id=>CREW.find(c=>c.id===id).name).join('、');
    const gain=recipe?Math.round(100*(crewStats('duck',0,recipe.stars).water/crewStats('duck',0,recipe.stars-1).water-1)):0;
    const message=recipe?`人数 ${this.units.length} → ${this.units.length-2}\n${pool} · 单人作业 +${gain}%`:this.staffMessage;
    if(status.textContent!==message)status.textContent=message;
    hire.disabled=this.bank<HIRE_COST||this.units.length>=16;
    merge.disabled=!recipe;
    const mergeLabel=recipe?`合成 → ${recipe.stars}★`:`合成 ${this.mergeSelection.length}/3`;
    if(merge.textContent!==mergeLabel)merge.textContent=mergeLabel;
    merge.title=`消耗 3 人，随机获得 1 人。可能合出：${pool}`;
    const key=this.units.map(u=>`${u.uid}:${this.unitStatus(u)}`).join(',')+':'+this.mergeSelection.join(',')+':'+this.newUnit;
    if(units.dataset.key===key)return;
    const scroll=units.scrollLeft;
    const focus=document.activeElement?.closest('.se-roster-units button');
    units.dataset.key=key;
    units.innerHTML=this.units.map(u=>{
      const name=CREW.find(c=>c.id===u.id).name;
      const chosen=this.mergeSelection.includes(u.uid);
      return this.button('selectUnit',u.uid,`${this.avatar(u.id)}<span><b>${name} ${'★'.repeat(u.stars)}</b><small>${this.unitStatus(u)}</small></span>`,`${chosen?'chosen':''} ${u.uid===this.newUnit?'new-unit':''}`)
        .replace('<button ',`<button aria-pressed="${chosen}" ${u.stars===3?'disabled ':''}`);
    }).join('');
    units.scrollLeft=scroll;
    if(this.newUnit!=null&&units.dataset.reveal!==String(this.newUnit)){
      units.dataset.reveal=String(this.newUnit);
      const newButton=units.querySelector(`[data-arg="${this.newUnit}"]`);
      if(newButton)units.scrollLeft=Math.max(scroll,newButton.offsetLeft+newButton.offsetWidth-units.clientWidth);
    }
    if(focus)units.querySelector(`[data-arg="${focus.dataset.arg}"]`)?.focus({preventScroll:true});
  }
  paintStation(bay,index,rect){
    const label=this.root.querySelector(`[data-slot="${index}"]`);
    label.hidden=rect.right<0;
    if(label.hidden)return;
    label.style.cssText=`left:${rect.left}px;top:${rect.top-47}px;width:${rect.right-rect.left}px`;
    const wear=bay.wear||0,operational=!bay.build&&!bay.serviceLeft;
    label.classList.toggle('device-worn',operational&&wear>=MAINTENANCE.due);
    label.classList.toggle('device-critical',operational&&wear>=MAINTENANCE.critical);
    label.querySelector('[data-worker]').textContent=`${index+1}号 · ${bay.worker?bay.worker.def.name+' '+'★'.repeat(bay.worker.stars||1):'空岗'}${bay.car&&bay.customer.special?' ✦':''}`;
    const progress=bay.car?.progress()||0;
    let phase='idle',status='等车';
    if(bay.serviceLeft){phase='service';status=`保养 ${Math.ceil(bay.serviceLeft)}s`;}
    else if(bay.build){phase='build';status=`装修 ${Math.ceil(bay.build)}s`;}
    else if(bay.change>0){phase='handoff';status='交接中';}
    else if(bay.car&&bay.age<.32){phase='arrival';status='进站';}
    else if(bay.car&&!bay.worker){phase='idle';status='可手洗';}
    else if(bay.car){
      phase=bay.worker.tool;
      status={water:'冲洗',foam:'打泡沫',scraper:'刮厚泥'}[phase]||'清洗';
    }else if(bay.paidAt!=null&&this.time-bay.paidAt<.6){phase='exit';status='出站';}
    else if(!bay.worker)status='待上岗';
    label.dataset.phase=phase;
    const stamina=this.units.find(u=>u.uid===bay.unit)?.stamina??100;
    const condition=label.querySelector('[data-condition]');
    condition.textContent=bay.build?'建设中':`Lv.${bay.level||1} · 设备 ${100-Math.round(wear*100)}%`;
    if(bay.car&&bay.customer.special)status=this.precisionComplete(bay)?'精洗达标':this.time>bay.precision.until?'精洗超时':`精洗 ${bay.precision.next}/${bay.precision.targets.length}`;
    label.querySelector('[data-work]').textContent=status;
    label.querySelector('[data-stamina]').textContent=bay.worker?`⚡${Math.floor(stamina)}%`:'';
    label.querySelector('[data-percent]').textContent=bay.car?`${Math.floor(progress*100)}%`:'';
    label.classList.toggle('manual-focus',this.pointer?.bay===index);
    label.querySelector('[data-progress]').style.width=`${progress*100}%`;
  }
  paintHud(){
    if(!this.units){super.paintHud();return;}if(!this.running)return;
    this.paintRoster();
    const key=`${this.bays.length}:${this.page}`;
    if(this.lastSlots!==key){this.lastSlots=key;this.root.querySelector('.sr-stations').innerHTML=this.bays.map((b,i)=>`<div class="sr-station" data-slot="${i}"><div class="bay-title"><b data-worker="${i}"></b><small data-stamina></small></div><div class="bay-readout"><small data-work="${i}"></small><small data-condition></small><small data-percent></small></div><div class="sr-meter"><i data-progress="${i}"></i></div></div>`).join('');}
    const hud=this.root.querySelector('.sr-hud');
    hud.classList.add('se-compact-hud');
    const remaining=Math.max(0,Math.ceil(this.mission.duration-this.time));
    const nextWave=this.wavePlan()[this.wave];
    const wave=this.time>=this.mission.duration?'收尾':nextWave?`车队 ${Math.max(0,Math.ceil(this.mission.duration*nextWave.at-this.time))}s`:'车队已到';
    const rate=Math.floor(this.served/Math.max(1,this.served+this.lost)*100);
    hud.innerHTML=`<div><small>${this.index+1} · ${this.mission.name}</small>${this.button('pause','','Ⅱ','sr-pause')}</div>
      <h2>${this.served}/${this.mission.goal} 单 <span>${remaining}s</span></h2>
      <p>当班 ¥${this.bank} · 工位 ${this.bays.length}/${this.tier.cap} · 流失 ${this.lost}</p>
      <p>¥${this.income}/${starTargets(this.index).gross} · 接单 ${rate}% <span>${wave}</span></p>`;

    const rects=this.rects();
    this.bays.forEach((bay,index)=>this.paintStation(bay,index,rects[index]));
    const queue=this.root.querySelector('.sr-queue');
    queue.style.top=`${garageGeometry(this.game,this.bays,this.page).road+13}px`;
    const queueKey=this.queue.map(c=>c.id).join(',');
    if(queue.dataset.key!==queueKey){
      queue.dataset.key=queueKey;
      queue.innerHTML=this.queue.map(c=>this.button('queue',c.id,'优先接车','se-queue-hit')).join('');
    }
    [...queue.children].forEach((button,i)=>{
      const label=`第 ${i+1} 辆车，剩余 ${Math.ceil(this.queue[i].wait)} 秒，点按优先接车`;
      button.setAttribute('aria-label',label);
      button.setAttribute('aria-pressed',String(this.queue[i].id===this.selected));
    });
    const buttons=this.root.querySelector('.sr-buttons');const buttonsKey=`${this.bank}:${this.armed}:${Math.floor(this.energy*100)}`;if(this.buttonsKey!==buttonsKey){this.buttonsKey=buttonsKey;buttons.innerHTML=this.button('manage','','工位')+this.button('staffing','','排班')+this.button('skill','',this.armed?'点车强冲':this.energy>=1?'⚡ 强冲就绪':`⚡ 强冲 ${Math.floor(this.energy*100)}%`,this.armed?'chosen':'');}
    const pages=this.root.querySelector('.sr-cards');
    const pageKey=`${this.bays.length}:${this.page}:${this.pickN}`;
    if(pages.dataset.key!==pageKey){
      pages.dataset.key=pageKey;
      pages.innerHTML=Array.from({length:Math.ceil(this.bays.length/4)},(_,p)=>this.button('page',p,`工位 ${p*4+1}–${Math.min(this.bays.length,p*4+4)}`,p===this.page?'chosen':'')).join('')+`<span>${this.pickN? '已选强化 '+(this.pickN-Number(this.mode==='pick')):'2 单选强化'}</span>`;
    }
  }
}
