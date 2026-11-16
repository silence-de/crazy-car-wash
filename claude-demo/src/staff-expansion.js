import {FACILITIES,facilityLevel,facilityValue,MAINTENANCE} from './shop-rules.js';
import {StaffRogue,Colleague,CREW} from './staff-rogue.js';
import {BAY_EXTENSION,SHOP_TIERS,starTargets,HIRE_COST,mergeCandidates,mergeUnits} from './expansion-rules.js';
import {sound} from './audio.js';
import {store} from './save.js';
import {drawGarage,garageGeometry,customerPaint} from './garage-art.js';
import {Rng} from './util.js';
import './staff-expansion.css';

export class ExpandingStaffRogue extends StaffRogue {
  get tier(){return SHOP_TIERS[this.save.shopTier||0];}
  get marketer(){return this.units?.find(u=>u.uid===this.marketingUnit&&!u.resting);}
  get pumpBonus(){return this.facilityBonus('pump');}
  facilityBonus(id){return facilityValue(id,facilityLevel(this.save,id));}
  orderWear(){return MAINTENANCE.wearPerOrder*(1-this.facilityBonus('workshop')/100);}
  addWear(bay){bay.wear=Math.min(MAINTENANCE.maxWear,(bay.wear||0)+this.orderWear());}
  get marketingRate(){
    const unit=this.marketer;
    return unit ? CREW.find(c=>c.id===unit.id).marketing*(1+.4*(unit.stars-1)) : 0;
  }
  home(){
    super.home();
    const next=SHOP_TIERS[(this.save.shopTier||0)+1];
    this.root.querySelector('header small').textContent='泡泡车行 · 街坊营业记';
    this.root.querySelector('header p').textContent='接住街坊的来车。招人清洗、招揽顾客，或把店扩大一点。';
    const shop=this.root.querySelector('.sr-shop');
    shop.querySelector('b').textContent=this.tier.name+' · 上限 '+this.tier.cap+' 工位';
    if(next){
      const gate=this.save.cleared<next.clears?`需完成第 ${next.clears} 关`:this.save.coins<next.cost?`还差 ¥${next.cost-this.save.coins}`:'可升级';
      shop.insertAdjacentHTML('beforeend',`<small>下一等级 · ${next.name} · 最高 ${next.cap} 工位 · ${gate}</small>${this.button('renovate','',`升级店铺 ¥${next.cost}`)}`);
      shop.querySelector('[data-sr=renovate]').disabled=this.save.coins<next.cost||this.save.cleared<next.clears;
    }else shop.insertAdjacentHTML('beforeend','<small>已达到最高店铺等级</small>');
    this.root.querySelector('.sr-cafe').remove();
    shop.insertAdjacentHTML('afterend',`<section class="shop-facilities" aria-label="永久设施"><h2>店铺设施</h2>${Object.entries(FACILITIES).map(([id,def])=>{
      const level=facilityLevel(this.save,id),upgrade=def.levels[level];
      const reason=!upgrade?'已满级':(this.save.shopTier||0)<upgrade.tier?`需达到店铺 ${upgrade.tier+1} 级`:this.save.coins<upgrade.cost?`还差 ¥${upgrade.cost-this.save.coins}`:'可升级';
      return `<article><div><b>${def.name} · ${level}/3</b><small>${def.effect} +${facilityValue(id,level)}${def.unit}${upgrade?` → +${upgrade.value}${def.unit}`:''}</small></div><div>${this.button('facility',id,upgrade?`升级 ¥${upgrade.cost}`:'已满级')}<small>${reason}</small></div></article>`;
    }).join('')}</section>`);
    this.root.querySelectorAll('[data-sr=facility]').forEach(button=>{
      const id=button.dataset.arg,next=FACILITIES[id].levels[facilityLevel(this.save,id)];
      button.disabled=!next||(this.save.shopTier||0)<next.tier||this.save.coins<next.cost;
    });
    this.root.querySelectorAll('.sr-mission').forEach((el,i)=>{
      const target=starTargets(i),best=this.save.bestStars?.[i];
      el.querySelector('small:last-of-type').textContent=`${180+i*30} 秒 · ${target.orders} 单过关 · 三星营业额 ¥${target.gross}、接单率 82%${best?' · 最佳 '+ '★'.repeat(best):''}`;
    });
    this.root.querySelector('.sr-note').textContent='每班从 2 个工位开始。店铺等级、设施、培训和最佳星级永久保留。';
  }
  begin(index){
    this.simulationScale=.55;this.units=null;this.lastSlots='';this.buttonsKey='';super.begin(index);this.mission={...this.mission,duration:180+index*30,goal:22+index*8,gap:6};
    this.playerWasher=new Colleague({id:'player',tools:['water','foam','scraper']},this);
    this.root.querySelector('.sr-controls>small').textContent='拖动车身亲自支援 · 无人上岗时也能洗';
    this.shiftStats={peakQueue:0,reliefs:0,unstaffedSeconds:0,services:0,serviceSpend:0};
    this.queueAlertAt=-Infinity;this.staffMessage='选三位同星员工可合成';this.managementUnit=null;
    this.marketingUnit=null;this.departures=[];this.impatient=0;this.bank=90;this.queueCapacity=8;this.page=0;this.unitSerial=2;this.mergeSelection=[];
    this.shopRng=new Rng(this.mission.seed^4351);this.mergeRng=new Rng(this.mission.seed^8211);
    this.units=this.save.team.map((id,i)=>({uid:i+1,id,stars:1}));this.owned=[...new Set(this.save.team)];
    this.bays.forEach((b,i)=>{b.unit=this.units[i].uid;b.worker.unit=b.unit;});
    this.root.append(this.root.querySelector('.sr-queue'));
    this.root.querySelector('.sr-controls').insertAdjacentHTML('afterbegin',`<section class="se-roster" aria-label="营业员工"><div class="se-roster-actions">${this.button('hire','',`招聘 ¥${HIRE_COST}`)}<small role="status"></small>${this.button('merge','','合成 0/3')}</div><div class="se-roster-units"></div></section>`);
    this.lastSlots='';this.notice='开张资金 ¥90 · 招聘 ¥25 · 完成 3 单开放第 3 工位';this.paintHud();
  }
  reconcile(){
    for(const b of this.bays){const u=this.units.find(u=>u.uid===b.unit&&u.uid!==this.marketingUnit&&!u.resting);if(!u){b.unit=null;b.worker=null;}else if(!b.worker||b.worker.unit!==u.uid){b.worker=new Colleague(CREW.find(c=>c.id===u.id),this);b.worker.unit=u.uid;b.worker.stars=u.stars;b.change=2;}}
    const seated=new Set(this.bays.map(b=>b.unit));
    for(const b of this.bays)if(!b.worker&&!b.build){const u=this.units.find(u=>!seated.has(u.uid)&&u.uid!==this.marketingUnit&&!u.resting);if(u){b.unit=u.uid;b.worker=new Colleague(CREW.find(c=>c.id===u.id),this);b.worker.unit=u.uid;b.worker.stars=u.stars;b.change=2;seated.add(u.uid);}}
  }
  manage(){this.mode='manage';this.pointer=null;this.managementUnit=null;this.managementPanel();}
  managementPanel(){
    const scroll=this.overlay?.querySelector('.sr-panel')?.scrollTop||0;
    this.overlay?.remove();
    const e=this.bays.length<this.tier.cap?BAY_EXTENSION[this.bays.length]:null;
    const candidate=this.units.find(u=>u.uid===this.managementUnit);
    this.panel(`<small>营业管理 · 全店已暂停</small><h2>工位与排班</h2><p>当班资金 ¥${this.bank} · 工位 ${this.bays.length}/${this.tier.cap}</p><div class="se-toolbar">${this.button('expand','',e?`扩建 ¥${e.cost} · ${this.served}/${e.served}单`:'已达店铺上限')}</div><div class="se-units">${this.units.map(u=>this.button('manageUnit',u.uid,`${CREW.find(c=>c.id===u.id).name} ${'★'.repeat(u.stars)}<small>${this.unitStatus(u)} · ${Math.floor(u.stamina??100)}%</small>`,u.uid===this.managementUnit?'chosen':'')).join('')}</div><p>${this.notice||''}</p>${this.button('manageClose','','继续营业','primary')}`);
    const rate=candidate?CREW.find(c=>c.id===candidate.id).marketing*(1+.4*(candidate.stars-1)):0;
    const marketing=candidate&&!candidate.resting?this.button('market',candidate.uid,`派 ${CREW.find(c=>c.id===candidate.id).name} 招揽 · 车流 +${Math.round(rate*100)}%`):'<small>选择一位员工安排招揽。招揽期间离开清洗工位。</small>';
    this.overlay.querySelector('.se-units').insertAdjacentHTML('afterend',`<div class="se-toolbar se-marketing">${this.marketingUnit?this.button('market',0,'召回招揽员工'):''}${marketing}${candidate&&!candidate.resting?this.button('rest',candidate.uid,'安排休息'):''}</div><div class="se-bays">${this.bays.map((b,i)=>this.button('upgrade',i,`${i+1}号 · ${b.build?'施工中':b.level===3?'满级':`Lv.${b.level||1} → ${(b.level||1)+1} · ¥${this.upgradeCost(b)}`}`)).join('')}</div>`);
    this.overlay.querySelector('.se-bays').insertAdjacentHTML('afterend',`<section class="shop-maintenance" aria-label="设备维护"><h3>设备维护</h3><small>磨损降低冲洗力度。保养可预约，洗完当前车辆再停机。</small>${this.bays.map((bay,i)=>{
      const wear=Math.round((bay.wear||0)*100);
      const status=bay.serviceLeft?`保养中 · ${Math.ceil(bay.serviceLeft)} 秒`:bay.serviceQueued?'已预约 · 洗完开工':bay.build?'施工中':(bay.wear||0)>=MAINTENANCE.critical?'磨损严重':(bay.wear||0)>=MAINTENANCE.due?'建议保养':'运转正常';
      const shortage=!bay.build&&!bay.serviceQueued&&!bay.serviceLeft&&(bay.wear||0)>=MAINTENANCE.due&&this.bank<MAINTENANCE.cost;
      const control=bay.serviceQueued?this.button('cancelService',i,'取消预约'):this.button('service',i,`保养 ¥${MAINTENANCE.cost}`);
      return `<article><div><b>${i+1}号 · 状态 ${100-wear}%</b><small>${status}${shortage?' · 当班资金不足':''}</small></div>${control}</article>`;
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
    this.overlay.querySelector('.sr-panel').scrollTop=scroll;
  }
  action(a,arg){
    if(a==='cafe'||a==='pump'||a==='facility'){
      const id=a==='facility'?arg:a;
      if(this.mode==='home'&&Object.hasOwn(FACILITIES,id)){
        const level=facilityLevel(this.save,id);
        const next=FACILITIES[id].levels[level];
        if(next&&(this.save.shopTier||0)>=next.tier&&this.save.coins>=next.cost){
          this.save.coins-=next.cost;
          (this.save.facilities||={})[id]=level+1;
          store.save();sound.milestone();this.home();
        }
      }
      return;
    }
    if(a==='rest'&&this.mode==='manage'){
      const u=this.units.find(u=>u.uid===Number(arg));
      if(u&&!u.resting&&(u.stamina??100)<95){
        u.resting=true;this.notice='已安排休息，体力恢复后可重新上岗。';this.reconcile();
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
        this.save.coins-=next.cost;this.save.shopTier=level;store.save();this.home();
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
    if(a==='manage'&&this.mode==='run'){this.manage();return;}
    if(a==='manageClose'&&this.mode==='manage'){this.overlay.remove();this.mode='run';this.paintHud();return;}
    if(a==='page'&&this.mode==='run'&&Number.isInteger(+arg)&&+arg>=0&&+arg<Math.ceil(this.bays.length/4)){this.page=+arg;this.pointer=null;this.lastSlots='';this.paintHud();return;}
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
        if(first&&first.stars!==unit.stars)this.mergeSelection=[];
        this.mergeSelection.push(id);
      }
      this.staffMessage='选三位同星员工可合成';
      this.paintRoster();return;
    }
    if(a==='hire'&&this.mode==='run'&&this.bank>=HIRE_COST&&this.units.length<16){
      this.bank-=HIRE_COST;
      const id=CREW[this.shopRng.int(0,CREW.length-1)].id;
      this.units.push({uid:++this.unitSerial,id,stars:1});
      if(!this.owned.includes(id))this.owned.push(id);
      this.staffMessage=`${CREW.find(c=>c.id===id).name}入队`;
      this.reconcile();this.paintHud();return;
    }
    if(a==='expand'&&this.mode==='manage'){const e=this.bays.length<this.tier.cap?BAY_EXTENSION[this.bays.length]:null;if(e&&this.bank>=e.cost&&this.served>=e.served){this.bank-=e.cost;this.bays.push({car:null,worker:null,unit:null,change:0,turn:0,level:1,build:5});this.page=Math.floor((this.bays.length-1)/4);this.notice=`第 ${this.bays.length} 工位开始施工，继续营业后 5 秒完工。`;this.lastSlots='';}this.managementPanel();return;}
    if(a==='merge'&&this.mode==='run'){
      const merged=mergeUnits(this.units,this.mergeSelection,this.owned,()=>this.mergeRng.next(),this.unitSerial+1);
      if(merged){this.unitSerial++;this.units=merged.units;if(!this.units.some(u=>u.uid===this.marketingUnit))this.marketingUnit=null;this.mergeSelection=[];this.reconcile();this.staffMessage=`获得 ${CREW.find(c=>c.id===merged.result.id).name} ${'★'.repeat(merged.result.stars)}`;sound.milestone();}
      this.paintHud();return;
    }
    if(a==='swap'&&this.mode==='run'){const slots=this.bays.filter(b=>!b.build);const units=slots.map(b=>b.unit);units.unshift(units.pop());slots.forEach((b,i)=>{b.unit=units[i];b.worker=null;});this.reconcile();this.notice='员工轮换，交接需要 2 秒';this.paintHud();return;}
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
  arrive(){
    super.arrive();
    const customer=this.queue.at(-1);
    customer.patience=customer.wait;
    customer.entered=this.time;
    this.shiftStats.peakQueue=Math.max(this.shiftStats.peakQueue,this.queue.length);
  }
  patience(){return 18+this.facilityBonus('cafe')+12*(this.cards.coffee||0);}
  leave(customer){
    super.leave(customer);
    this.impatient++;
    sound.grumble();
    if(this.selected===customer.id)this.selected=0;
    this.departures.push({customer,time:this.time});
  }
  arrivalGap(){
    const base=this.time<45?6.2:this.time<90?4.6:this.time<135?3.4:2.7;
    return base/(1+this.marketingRate);
  }
  updateStamina(dt){
    let rotate=false;
    for(const u of this.units){
      const bay=this.bays.find(b=>b.unit===u.uid);
      const washing=bay?.car&&bay.change<=0;
      const marketing=u.uid===this.marketingUnit;
      const drain={duck:2.7,rabbit:3.1,dog:2.2}[u.id]/(1+.18*(u.stars-1));
      const change=u.resting?8*(1+this.facilityBonus('lounge')/100):washing?-drain:marketing?-drain*.43:bay?1.1:4;
      u.stamina=Math.max(0,Math.min(100,(u.stamina??100)+change*dt));
      if(!u.resting&&u.stamina===0){
        u.resting=true;rotate=true;
        if(bay)bay.reliefAt=this.time;
      }else if(u.resting&&u.stamina>=78){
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
    const before=b.car.progress();
    washer.wash(b.car,this.simulationScale,dt);
    p.px=p.x;p.py=p.y;
    if(b.car.progress()>before)this.energy=Math.min(1,this.energy+dt*.015);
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
    this.save.bestStars||={};
    this.save.bestStars[this.index]=Math.max(stars,this.save.bestStars[this.index]||0);
    this.income=Math.floor(gross*.3);
    super.finish();
    this.overlay.querySelector('p').insertAdjacentHTML('afterend',`<p class="se-rating">${'★'.repeat(stars)}${'☆'.repeat(3-stars)}</p><p>营业额 ¥${gross} / ¥${target.gross} · 接单率 ${Math.floor(rate*100)}% / 82% · 等不及离开 ${this.impatient} 辆</p><p>¥${this.income} 存入店铺 · 本班建成 ${this.bays.filter(b=>!b.build).length} 个工位</p>`);
    this.shiftDebrief(gross,target);
  }
  shiftDebrief(gross,target){
    const {peakQueue,reliefs,unstaffedSeconds}=this.shiftStats;
    const waiting=Math.round(unstaffedSeconds);
    const capacityLoss=this.lost-this.impatient;
    let advice='下一班可以换一种员工组合，试试不同的开店节奏。';
    if(waiting>=5)advice='工位有车却没人洗。可以先招一位候补，或趁车流少时安排员工休息。';
    else if(this.lost>0)advice='有客人没等到工位。可以在车队到店前扩建、保养设备，或在店里建咖啡角。';
    else if(gross<target.gross)advice='车基本接住了。可以派候补员工招揽顾客，提高营业额。';
    const next=SHOP_TIERS[(this.save.shopTier||0)+1];
    const growth=next&&this.save.cleared>=next.clears
      ? this.save.coins>=next.cost
        ? `回店可以装修为「${next.name}」，单局最多 ${next.cap} 个工位。`
        : `再存 ¥${next.cost-this.save.coins} 可装修店铺，单局上限升到 ${next.cap} 个工位。`
      : '回店可以用店铺资金培训员工、升级水枪或建设咖啡角。';
    this.overlay.querySelector('.sr-panel>button').insertAdjacentHTML('beforebegin',
      `<div class="se-debrief"><b>这一班怎么运转</b><p>峰值排队 ${peakQueue} 辆 · 候补接手 ${reliefs} 次 · 有车空岗 ${waiting} 秒 · 队满未入场 ${capacityLoss} 辆</p><p>保养完成 ${this.shiftStats.services} 次 · 当班维护支出 ¥${this.shiftStats.serviceSpend}</p><p>${advice}</p><p>${growth}</p></div>`);
  }
  rects(){return garageGeometry(this.game,this.bays||[],this.page||0).rects;}
  render(ctx){
    drawGarage(ctx,this);
  }
  unitStatus(u){
    if(u.resting)return '休息';
    if(u.uid===this.marketingUnit)return '招揽';
    const bay=this.bays.findIndex(b=>b.unit===u.uid);
    return bay<0?'候补':`${bay+1}号位`;
  }
  paintRoster(){
    const panel=this.root.querySelector('.se-roster');
    const units=panel.querySelector('.se-roster-units');
    const recipe=mergeCandidates(this.units,this.mergeSelection);
    const hire=panel.querySelector('[data-sr=hire]');
    const merge=panel.querySelector('[data-sr=merge]');
    const status=panel.querySelector('small');
    const pool=this.owned.map(id=>CREW.find(c=>c.id===id).name).join('、');
    const message=recipe?`消耗 3 人，随机得 1 人\n${pool}`:this.staffMessage;
    if(status.textContent!==message)status.textContent=message;
    hire.disabled=this.bank<HIRE_COST||this.units.length>=16;
    merge.disabled=!recipe;
    const mergeLabel=recipe?`合成 → ${recipe.stars}★`:`合成 ${this.mergeSelection.length}/3`;
    if(merge.textContent!==mergeLabel)merge.textContent=mergeLabel;
    merge.title=`消耗 3 人，随机获得 1 人。可能合出：${pool}`;
    const key=this.units.map(u=>`${u.uid}:${this.unitStatus(u)}`).join(',')+':'+this.mergeSelection.join(',');
    if(units.dataset.key===key)return;
    const scroll=units.scrollLeft;
    const focus=document.activeElement?.closest('.se-roster-units button');
    units.dataset.key=key;
    units.innerHTML=this.units.map(u=>{
      const name=CREW.find(c=>c.id===u.id).name;
      const chosen=this.mergeSelection.includes(u.uid);
      return this.button('selectUnit',u.uid,`${this.avatar(u.id)}<span><b>${name} ${'★'.repeat(u.stars)}</b><small>${this.unitStatus(u)}</small></span>`,chosen?'chosen':'')
        .replace('<button ',`<button aria-pressed="${chosen}" ${u.stars===3?'disabled ':''}`);
    }).join('');
    units.scrollLeft=scroll;
    if(focus)units.querySelector(`[data-arg="${focus.dataset.arg}"]`)?.focus({preventScroll:true});
  }
  paintHud(){
    if(!this.units){super.paintHud();return;}if(!this.running)return;
    this.paintRoster();
    const key=`${this.bays.length}:${this.page}`;
    if(this.lastSlots!==key){this.lastSlots=key;this.root.querySelector('.sr-stations').innerHTML=this.bays.map((b,i)=>`<div class="sr-station" data-slot="${i}"><b data-worker="${i}"></b><small data-work="${i}"></small><div class="sr-meter"><i data-progress="${i}"></i></div></div>`).join('');}
    this.root.querySelector('.sr-hud').innerHTML=`<div><small>第 ${this.index+1} 关 · ${this.mission.name}</small>${this.button('pause','','Ⅱ','sr-pause')}</div><h2>${this.served}/${this.mission.goal} 单 <span>${Math.max(0,Math.ceil(this.mission.duration-this.time))}s</span></h2><p>当班 ¥${this.bank} · 工位 ${this.bays.length}/${this.tier.cap} · 流失 ${this.lost}</p><p>营业额 ¥${this.income} / ¥${starTargets(this.index).gross} · 接单率 ${Math.floor(this.served/Math.max(1,this.served+this.lost)*100)}%</p><small>${this.time>=this.mission.duration?'入口关闭 · 处理剩余车辆':!this.wave?`车队 ${Math.max(0,Math.ceil(this.mission.duration*.55-this.time))} 秒后到店`:'车队已到 · 留意排队'} · 车流 +${Math.round(this.marketingRate*100)}% · 离队 ${this.impatient} · 休息 ${this.units.filter(u=>u.resting).length}</small>`;
    const rects=this.rects();this.bays.forEach((b,i)=>{const el=this.root.querySelector(`[data-slot="${i}"]`),r=rects[i];el.hidden=r.right<0;el.style.cssText=`left:${r.left}px;top:${r.top-47}px;width:${r.right-r.left}px`;el.querySelector('[data-worker]').textContent=`${i+1}号 Lv.${b.level||1} · ${b.worker?b.worker.def.name+' '+ '★'.repeat(b.worker.stars||1):'空岗 · 请招聘'}`;el.querySelector('[data-work]').textContent=b.serviceLeft?`保养 ${Math.ceil(b.serviceLeft)}s`:b.build?`装修 ${Math.ceil(b.build)}s`:b.change>0?'替班交接中…':b.car?`${b.worker?{water:'冲洗',foam:'软化',scraper:'刮除'}[b.worker.tool]||'清洗':'空岗 · 可手洗'} ${Math.floor(b.car.progress()*100)}%`:'准备接车';const stamina=this.units.find(u=>u.uid===b.unit)?.stamina??100;el.querySelector('[data-work]').textContent+=b.worker?` · ⚡${Math.floor(stamina)}%`:'';if(b.serviceQueued)el.querySelector('[data-work]').textContent+=' · 已约保养';else if(!b.serviceLeft&&(b.wear||0)>=MAINTENANCE.due)el.querySelector('[data-work]').textContent+=` · 状态 ${100-Math.round(b.wear*100)}%`;el.querySelector('[data-progress]').style.width=`${b.car?b.car.progress()*100:0}%`;});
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
    const buttons=this.root.querySelector('.sr-buttons');const buttonsKey=`${this.bank}:${this.armed}:${Math.floor(this.energy*100)}`;if(this.buttonsKey!==buttonsKey){this.buttonsKey=buttonsKey;buttons.innerHTML=this.button('manage','',`工位 / 排班 ¥${this.bank}`)+this.button('swap','','轮换')+this.button('skill','',this.armed?'点车身释放':`⚡${Math.floor(this.energy*100)}%`,this.armed?'chosen':'');}
    const pages=this.root.querySelector('.sr-cards');
    const pageKey=`${this.bays.length}:${this.page}:${this.pickN}`;
    if(pages.dataset.key!==pageKey){
      pages.dataset.key=pageKey;
      pages.innerHTML=Array.from({length:Math.ceil(this.bays.length/4)},(_,p)=>this.button('page',p,`工位 ${p*4+1}–${Math.min(this.bays.length,p*4+4)}`,p===this.page?'chosen':'')).join('')+`<span>${this.pickN? '已选强化 '+(this.pickN-Number(this.mode==='pick')):'每两单选强化'}</span>`;
    }
  }
}
