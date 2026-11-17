const {chromium}=require('../../node_modules/playwright-core');const fs=require('fs'),path=require('path'),assert=require('assert');
(async()=>{const out=path.resolve('output/playwright/expansion-v9');fs.mkdirSync(out,{recursive:true});const browser=await chromium.launch({executablePath:path.join(process.env.HOME,'Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell')});const report={errors:[],runs:[]};try{for(const[name,w,h]of[['mobile',390,844],['narrow',360,780],['desktop',1280,900]]){const ctx=await browser.newContext({viewport:{width:w,height:h}}),p=await ctx.newPage();p.on('pageerror',e=>report.errors.push(e.message));await p.goto('http://127.0.0.1:5198/?v=9');await p.locator('.lobby-home').waitFor();await p.locator('[data-sr=begin][data-arg="0"]').click();const opening=await p.evaluate(()=>{
  const r=window.__bb.game.staffRogue;
  r.game.speed=0;r.begin(0);r.update(.05);
  const both=r.bays.every(b=>!!b.car), tools=new Set(), cars=r.bays.map(b=>b.car);
  for(let i=0;i<120&&r.mode==='run';i++){
    r.update(.05);
    for(const b of r.bays)if(b.car)tools.add(b.worker?.tool);
  }
  return {both,foam:tools.has('foam'),progress:cars.every(car=>car.progress()>0)};
});
assert.deepEqual(opening,{both:true,foam:true,progress:true});
const strong=await p.evaluate(()=>{
  const run=window.__bb.game.staffRogue;
  run.begin(0);
  for(let i=0;i<9;i++)run.update(.05);
  const bay=run.bays[0],rect=run.rects()[0];
  run.armed=true;
  run.down(rect.cx,rect.cy);
  return {manual:bay.manualWork,spent:run.energy===0};
});
assert(strong.manual>0&&strong.spent);
const closing=await p.evaluate(()=>{
  const run=window.__bb.game.staffRogue;
  const save={...run.save};
  run.begin(0);run.time=run.mission.duration;run.served=2;run.queue.length=0;
  run.update(.05);
  const result={mode:run.mode,panels:run.root.querySelectorAll('.sr-overlay').length};
  Object.assign(run.save,save);
  delete run.save.attempts;
  localStorage.clear();
  return result;
});
assert.deepEqual(closing,{mode:'result',panels:1});
const impact=await p.evaluate(()=>{
  const run=window.__bb.game.staffRogue;
  run.begin(0);
  for(let j=0;j<10;j++)run.update(.05);
  const bay=run.bays[0], rect=run.rects()[0];
  bay.worker=null;
  run.down(rect.cx,rect.cy);
  const before=bay.car.progress();
  for(let j=0;j<8;j++)run.update(.05);
  const card=run.root.querySelector('[data-slot="0"]');
  return {
    progress:bay.car.progress()>before,impact:!!bay.cleanImpact,focus:card.classList.contains('manual-focus'),
    fits:card.querySelector('.sr-meter').getBoundingClientRect().bottom<=card.getBoundingClientRect().bottom,
  };
});
assert.deepEqual(impact,{progress:true,impact:true,focus:true,fits:true});
await p.screenshot({path:path.join(out,name+'-wash-polish.png')});
const precision=await p.evaluate(()=>{
  const run=window.__bb.game.staffRogue;
  run.begin(0);
  while(run.serial<5)run.arrive();
  const bay=run.bays[0],customer=run.queue.find(c=>c.special);
  run.seat(bay,customer);
  const task=bay.precision;
  const blast=(target)=>run.recordManualWash(bay,target.x,target.y,()=>bay.car.water(target.x,target.y,57,1,8));
  blast(task.targets[1]);
  const ignoresWrongRing=task.next===0;
  bay.car.dispose();
  run.seat(bay,customer);
  const reordered=bay.precision;
  for(const target of reordered.targets){
    for(let i=0;i<8&&reordered.targets[reordered.next]===target;i++)blast(target);
  }
  const complete=run.precisionComplete(bay);
  bay.car.dispose();
  run.seat(bay,{...customer,timed:true});
  run.time=bay.precision.until+1;
  blast(bay.precision.targets[0]);
  return {ignoresWrongRing,complete,expired:bay.precision.next===0};
});
assert.deepEqual(precision,{ignoresWrongRing:true,complete:true,expired:true});
const cardPool=await p.evaluate(()=>{
  const run=window.__bb.game.staffRogue;
  run.begin(0);
  run.cards={wide:1,pressure:2,foam:2,handoff:1,turnover:1,coffee:2,prewash:2};
  run.offer();
  return [...run.offers];
});
assert.deepEqual(cardPool,['wide']);
assert.match(await p.locator('.boost-picker [data-sr=pick]').innerText(), /原 \+15%[\s\S]*\+30%/);
await p.locator('.boost-picker [data-sr=pick]').click();
assert.equal(await p.evaluate(()=>window.__bb.game.staffRogue.cards.wide),2);
await p.screenshot({path:path.join(out,name+'-start.png')});
const pressure=await p.evaluate(()=>{
  const r=window.__bb.game.staffRogue;
  r.begin(0);
  const current=r.queue.slice(), turns=r.bays.map(b=>b.turn);
  r.queue.length=0;r.arrive();r.queue[0].wait=3;
  const calm=r.queuePressure().level;
  r.bays.forEach(b=>{b.turn=2;});
  const urgent=r.queuePressure().level;
  r.queue[0].wait=7;
  const busy=r.queuePressure().level;
  r.queue=current;r.bays.forEach((b,i)=>{b.turn=turns[i];});
  return {calm,urgent,busy};
});
assert.deepEqual(pressure,{calm:'calm',urgent:'urgent',busy:'busy'});
await p.locator('.se-roster [data-sr=hire]').click();
assert.equal(await p.locator('.se-roster .new-unit').count(),1);
const before=await p.evaluate(()=>{
  const r=window.__bb.game.staffRogue;
  r.update(.05);window.__mergeCars=r.bays.map(b=>b.car);
  return {owned:[...r.owned],count:r.units.length};
});
for(const slot of await p.locator('.se-roster [data-sr=selectUnit]').all())await slot.click();
await p.screenshot({path:path.join(out,name+'-merge-ready.png')});
await p.locator('.se-roster [data-sr=merge]').click();
const merge=await p.evaluate(()=>{
  const r=window.__bb.game.staffRogue;
  return {after:r.units.length,unit:r.units.find(u=>u.stars===2),mode:r.mode,
    carsPreserved:window.__mergeCars.every((car,i)=>car===r.bays[i].car),
    water:r.bays.find(b=>b.worker?.stars===2)?.worker.stats.water};
});
assert(merge.unit&&before.owned.includes(merge.unit.id)&&merge.after===before.count-2);
assert.equal(merge.mode,'run');assert(merge.carsPreserved);
assert.match(await p.locator('.se-roster .new-unit').innerText(),/★★/);
assert(Math.abs(merge.water-({duck:100,rabbit:95,dog:130}[merge.unit.id]*1.65))<1e-8);
await p.screenshot({path:path.join(out,name+'-merge.png')});
await p.evaluate(()=>{const r=window.__bb.game.staffRogue;r.save.shopTier=1;r.begin(2);});
const run=await p.evaluate(()=>{const r=window.__bb.game.staffRogue;r.game.speed=0;let n=0;while(r.running&&n++<5700){if(r.mode==='pick')r.action('pick',r.offers.find(x=>['pressure','wide','prewash','burst'].includes(x))||r.offers[0]);if(r.mode==='run'){const e=[null,null,[3,40],[7,50],[12,60],[18,70],[26,80],[36,90]][r.bays.length];const vacant=r.bays.some(b=>!b.worker);if(vacant&&r.bank>=25&&r.units.length<16)r.action('hire','');else if(e&&r.served>=e[0]&&r.bank>=e[1]){r.manage();r.action('expand','');r.action('manageClose','');}r.update(.05);if(r.bays.length===8&&r.bays.every(b=>b.worker))break;}}return {time:r.time,served:r.served,bays:r.bays.length,units:r.units.length,bank:r.bank,mode:r.mode};});report.runs.push({name,merge,...run});assert.equal(run.bays,8,JSON.stringify(run));await p.screenshot({path:path.join(out,name+'-eight.png')});await p.locator('[data-sr=page][data-arg="1"]').click();await p.screenshot({path:path.join(out,name+'-page2.png')});const background=await p.evaluate(()=>{const r=window.__bb.game.staffRogue;const served=r.served;r.mode='run';for(let i=0;i<100;i++){r.update(.05);if(r.mode==='pick')r.action('pick',r.offers[0]);}return{served:r.served,previous:served,hidden:r.bays.slice(0,4).map(b=>b.car?.progress())};});assert(background.served>=background.previous);await p.locator('[data-sr=manage]').click();await p.screenshot({path:path.join(out,name+'-eight-management.png')});const geom=await p.evaluate(()=>({scroll:document.documentElement.scrollWidth>innerWidth+1,clipped:[...document.querySelectorAll('.sr-panel button')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+3).map(e=>e.textContent)}));assert(!geom.scroll&&!geom.clipped.length,JSON.stringify(geom));await p.locator('[data-sr=manageClose]').click();const finish=await p.evaluate(()=>{const r=window.__bb.game.staffRogue,before=r.save.coins;let n=0;while(r.running&&n++<3300){if(r.mode==='pick')r.action('pick',r.offers[0]);r.update(.05);}return{mode:r.mode,served:r.served,income:r.income,delta:r.save.coins-before};});assert.equal(finish.mode,'result');assert.equal(finish.income,Math.floor(finish.served*30*.3));assert.equal(finish.delta,finish.income);report.runs.at(-1).finish=finish;await p.screenshot({path:path.join(out,name+'-result.png')});await ctx.close();}assert.equal(report.errors.length,0);}catch(e){report.failure=e.stack;process.exitCode=1;}finally{fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));await browser.close();}console.log(JSON.stringify(report,null,2));})();
