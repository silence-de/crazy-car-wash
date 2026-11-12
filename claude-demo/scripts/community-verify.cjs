// Real-browser chapter traversal and layout review. Uses actual washing, never debugFinish().
// Start Vite first, then: node claude-demo/scripts/community-verify.cjs
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('../../node_modules/playwright-core');
const EXE = path.join(process.env.HOME, 'Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell');
const BASE = process.env.COMMUNITY_URL || 'http://127.0.0.1:5198/';
const OUT = path.resolve(__dirname, '../../output/playwright/community-v8');
const report = { checks: [], layouts: [], journeys: [], errors: [] };
const check = (ok, name, detail) => { report.checks.push({ ok: !!ok, name, detail }); if (!ok) throw new Error(`${name}: ${JSON.stringify(detail)}`); };

async function layout(page, label) {
  await page.waitForTimeout(320); // Finish modal transitions before geometry and visual capture.
  const info = await page.evaluate(() => {
    const visible = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
    const result = { hscroll: document.documentElement.scrollWidth > innerWidth + 1, clipped: [], overlaps: [], buttons: [], hudOverlap: [] };
    for (const el of document.querySelectorAll('.community-hub button, .modal button, .community-objective, .community-brief p, .community-result p')) {
      if (!visible(el)) continue;
      const r = el.getBoundingClientRect();
      if (el.scrollWidth > el.clientWidth + 3) result.clipped.push(el.textContent.slice(0,60));
      if (el.tagName === 'BUTTON' && (r.width < 40 || r.height < 40)) result.buttons.push({ text: el.textContent.slice(0,30), w:r.width,h:r.height });
    }
    for (const sel of ['.community-header','.community-chapter','.community-changes','.community-actions','.community-gears','.community-neighbors','.wash-ui .topbar']) {
      const parent = document.querySelector(sel);
      if (!parent || !visible(parent)) continue;
      const kids = [...parent.children].filter(visible);
      for(let i=0;i<kids.length;i++) for(let j=i+1;j<kids.length;j++) {
        const a=kids[i].getBoundingClientRect(),b=kids[j].getBoundingClientRect();
        if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>3 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>3) result.overlaps.push(sel);
      }
    }
    const boxes = ['.wash-ui .topbar','.community-objective','.wash-ui .cust','.wash-ui .partrow','.wash-ui .dock'].map(sel=>({sel,el:document.querySelector(sel)})).filter(x=>x.el && visible(x.el));
    for(let i=0;i<boxes.length;i++) for(let j=i+1;j<boxes.length;j++) {
      const a=boxes[i].el.getBoundingClientRect(),b=boxes[j].el.getBoundingClientRect();
      if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>3 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>3) result.hudOverlap.push([boxes[i].sel,boxes[j].sel]);
    }
    return result;
  });
  report.layouts.push({ label, ...info });
  check(!info.hscroll && !info.clipped.length && !info.overlaps.length && !info.buttons.length && !info.hudOverlap.length, `layout ${label}`, info);
  await page.screenshot({ path: path.join(OUT, `${label}.png`) });
}

async function drive(page, priority = true, untilBus = false) {
  return page.evaluate(({ priority, untilBus }) => {
    const { game, wash: w } = window.__bb;
    game.speed = 0;
    let target = null, lastId = '', steps = 0;
    const ticketInitiallyPresent = w.run.contract.id !== 'ticket' || !!w.car?.objects.some(o=>o.id==='ticket');
    while (!w.closing && steps++ < 14000) {
      if (untilBus && w.cur?.type === 'bus' && w.state === 'washing') break;
      if (w.cur?.communityId !== lastId) { target = null; lastId = w.cur?.communityId; }
      if (priority) {
        const urgent = w.queue.find(c => c.communityId === 'chi-delivery');
        if (urgent && w.nextPick !== urgent.id) w.pick(urgent.id);
      }
      if (w.state === 'washing' && w.slideT <= 0) {
        if (!target || steps % 4 === 0) target = w.car.dirtiestSpot(...w.visibleRange());
        let xy = target ? w.toScreen(...target) : [game.W / 2, (w.ui.bayRect().top + w.ui.bayRect().bottom) / 2];
        xy = [xy[0]+Math.sin(steps*.9)*10,xy[1]+Math.cos(steps*.7)*8];
        if (!w.pointer.down) w.pointerDown(...xy, 1);
        else {
          const dx=xy[0]-w.pointer.x,dy=xy[1]-w.pointer.y,k=Math.min(1,600*.05/Math.max(1,Math.hypot(dx,dy)));
          w.pointerMove(w.pointer.x+dx*k,w.pointer.y+dy*k,1);
        }
      }
      w.update(.05);
      game.particles.update(.05); game.floaters.update(.05); game.flyers.update(.05); game.burst.update(.05,()=>w.ui.coinTarget());
    }
    w.pointerUp();
    return { contract:w.run.contract.id, finished:w.closing, steps, ticketInitiallyPresent, elapsed:w.time, served:w.served, order:w.run.order, found:[...w.run.found], state:w.state, type:w.cur?.type, progress:w.car?.progress(), remaining:w.car?.remaining(), segments:w.segs?.length, tool:w.tool, objects:w.car?.objects.filter(o=>!o.dead).map(o=>({kind:o.kind,soft:o.softened,hp:o.hp})), chapter:JSON.parse(JSON.stringify(window.__bb.store.s.community)) };
  }, {priority,untilBus});
}

async function runContract(page, vp, id, { priority = true, shots = true } = {}) {
  await page.locator(`.community-hub [data-act="communityOpen"][data-arg="${id}"]`).first().click();
  await page.locator('.community-brief').waitFor();
  if (shots) await layout(page,`${vp}-${id}-brief`);
  await page.locator('[data-act="communityBegin"]').click();
  await page.waitForFunction(()=>window.__bb.wash.run?.contract && !window.__bb.game.ui.modalOpen);
  await page.evaluate(()=>window.__bb.game.speed=0);
  // Advance only the real arrival animation so HUD screenshots include the actual car.
  await page.evaluate(()=>{const w=window.__bb.wash; for(let i=0;i<40&&w.state!=='washing';i++)w.update(.05);});
  if (shots) await layout(page,`${vp}-${id}-wash`);
  if (id === 'opening') {
    const point = await page.evaluate(()=>{const w=window.__bb.wash; return {xy:w.toScreen(...w.car.dirtiestSpot(...w.visibleRange())),W:w.game.W,H:w.game.H};});
    const rect=await page.locator('#game').boundingBox();
    await page.evaluate(()=>window.__bb.game.speed=1);
    await page.mouse.move(rect.x+point.xy[0]/point.W*rect.width,rect.y+point.xy[1]/point.H*rect.height); await page.mouse.down();
    for(let i=0;i<16;i++){await page.mouse.move(rect.x+(point.xy[0]+Math.sin(i)*22)/point.W*rect.width,rect.y+(point.xy[1]+Math.cos(i)*15)/point.H*rect.height);await page.waitForTimeout(20);}
    await page.mouse.up(); await page.evaluate(()=>window.__bb.game.speed=0);
    if(shots)await layout(page,`${vp}-real-spray`);
  }
  if(id==='filmnight') {
    const bus = await drive(page,priority,true);
    check(bus.type==='bus' && bus.segments>=2,'long community vehicle uses real segments',bus);
    if(shots)await layout(page,`${vp}-bus`);
  }
  const result = await drive(page,priority);
  report.journeys.push({vp,...result});
  check(result.finished && result.chapter.completed[id],`${vp} actual clean ${id}`,result);
  if(id==='ticket') check(result.ticketInitiallyPresent && result.found.includes('ticket') && result.chapter.ticket,`${vp} ticket is physically discovered`,result);
  if(id==='deliveries'&&priority)check(result.chapter.wishes.deliveries,`${vp} priority wish awarded`,result.order);
  await page.locator('.community-result').waitFor();
  if(shots)await layout(page,`${vp}-${id}-result`);
  await page.locator('.community-result [data-act="communityHome"]').click();
  await page.locator('.community-hub:not(.hidden)').waitFor();
}

(async()=>{
  fs.mkdirSync(OUT,{recursive:true});
  const browser=await chromium.launch({executablePath:EXE,headless:true,args:['--no-proxy-server']});
  try {
    for(const vp of [{id:'mobile',w:390,h:844},{id:'narrow',w:360,h:780},{id:'desktop',w:1280,h:900}]) {
      const ctx=await browser.newContext({viewport:{width:vp.w,height:vp.h},deviceScaleFactor:1,reducedMotion:'reduce'});
      const page=await ctx.newPage(); page.on('pageerror',e=>report.errors.push(e.message));
      await page.goto(`${BASE}?v=8`);
      await page.locator('.community-main').waitFor();
      await layout(page,`${vp.id}-hub-opening`);
      await runContract(page,vp.id,'opening');
      await layout(page,`${vp.id}-hub-neighbors`);
      await page.reload(); await page.locator('.community-main').waitFor();
      check(await page.evaluate(()=>!!window.__bb.store.s.community.completed.opening),`${vp.id} completed chapter survives reload`);
      await runContract(page,vp.id,'flowers');
      await page.locator('[data-act="communityGear"][data-arg="fan"]').click();
      await runContract(page,vp.id,'deliveries');
      await runContract(page,vp.id,'ticket');
      await page.locator('[data-act="communityGear"][data-arg="focus"]').click();
      await runContract(page,vp.id,'filmnight');
      await layout(page,`${vp.id}-hub-finale`);
      await page.locator('.community-hub [data-act="communityNeighbor"][data-arg="chen"]').first().click();
      await layout(page,`${vp.id}-letter`);
      await page.locator('.community-letter [data-act="communityHome"]').click();
      // Pause/quit returns safely to the completed chapter, without an accidental old-day result.
      await page.locator('.community-archive [data-arg="opening"]').click();
      await page.locator('[data-act="communityBegin"]').click();
      await page.locator('[data-act="pause"]').click();
      await layout(page,`${vp.id}-pause`);
      await page.locator('.pause [data-act="settings"]').click();
      await layout(page,`${vp.id}-settings`);
      await page.locator('.modal [data-act="closeModal"]').click();
      await page.locator('.pause [data-act="quitDay"]').click();
      check(await page.evaluate(()=>!!window.__bb.store.s.community.completed.filmnight),`${vp.id} quit keeps chapter progress`);
      await page.reload();
      check(await page.evaluate(()=>window.__bb.store.s.community?.equipment==='focus' && !!window.__bb.store.s.community.ticket),`${vp.id} gear and collection persist`);
      await ctx.close();
    }
    // Actual skip-side and missed-wish path, using standard equipment through the final bus.
    const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'}),page=await ctx.newPage();
    page.on('pageerror',e=>report.errors.push(e.message));
    await page.goto(`${BASE}?v=8`);
    for(const id of ['opening','deliveries','filmnight'])await runContract(page,'skip-sides',id,{priority:false,shots:false});
    const skipped=await page.evaluate(()=>window.__bb.store.s.community);
    check(skipped.completed.filmnight&&!skipped.completed.flowers&&!skipped.completed.ticket&&!skipped.wishes.deliveries,'standard equipment and missed optional wish can finish chapter',skipped);
    await ctx.close();
    for(const v of ['4','7']){
      const ctx=await browser.newContext(),page=await ctx.newPage();
      page.on('pageerror',e=>report.errors.push(e.message));
      await page.goto(`${BASE}?v=${v}`); await page.locator('.run-intro').waitFor();
      const old=await page.evaluate(()=>({v:window.__bb.wash.run.T.id,t:window.__bb.wash.timeLeft,community:!document.querySelector('.community-hub').classList.contains('hidden')}));
      check(old.v===`v${v}`&&old.t===270&&!old.community,`v${v} retains its original run`,old);
      await ctx.close();
    }
    check(report.errors.length===0,'no browser exceptions',report.errors);
  } catch(e) { report.failure=e.stack; process.exitCode=1; }
  finally {fs.writeFileSync(path.join(OUT,'report.json'),JSON.stringify(report,null,2));await browser.close();}
  console.log(JSON.stringify({checks:report.checks.length,layouts:report.layouts.length,journeys:report.journeys.length,errors:report.errors,failure:report.failure},null,2));
})();
