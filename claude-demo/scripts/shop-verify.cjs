const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright-core');

async function verify() {
  const out = path.resolve('output/playwright/shop-v9');
  fs.mkdirSync(out, {recursive:true});
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || path.join(process.env.HOME,
      'Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell'),
  });
  try {
    for (const [width,height] of [[360,780],[390,844],[1280,900]]) {
      const page = await browser.newPage({viewport:{width,height}});
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto('http://127.0.0.1:5198/?v=9');
      const facility = id => page.locator(`[data-sr=facility][data-arg=${id}]`);
      const lobby = page.locator('.lobby-home');
      const openPage = id => page.locator(`[data-sr=homePage][data-arg=${id}]`).click();
      await lobby.waitFor();
      assert.equal(await page.locator('[data-sr=begin]').count(), 1);
      assert.equal(await facility('pump').count(), 0);
      await page.screenshot({path:path.join(out,`${width}-lobby.png`)});
      await openPage('levels');
      assert.equal(await page.locator('.level-map [data-sr=begin]:disabled .level-lock').count(), 2);
      assert.equal(await page.locator('.level-next [data-sr=begin]').getAttribute('data-arg'),'0');
      await page.screenshot({path:path.join(out,`${width}-level-map.png`)});
      await openPage('lobby');
      await openPage('crew');
      assert.equal(await page.locator('[data-sr=train]').count(), 3);
      await page.getByRole('button',{name:'换到2号工位'}).first().click();
      assert.deepEqual(await page.evaluate(()=>window.__bb.game.staffRogue.save.team),['rabbit','duck']);
      await page.locator('[data-sr=team][data-arg="dog:1"]').click();
      assert.deepEqual(await page.evaluate(()=>window.__bb.game.staffRogue.save.team),['rabbit','dog']);
      await page.locator('[data-sr=team][data-arg="duck:0"]').click();
      await page.locator('[data-sr=team][data-arg="rabbit:1"]').click();
      assert.deepEqual(await page.evaluate(()=>window.__bb.game.staffRogue.save.team),['duck','rabbit']);
      const trainDuck = page.locator('[data-sr=train][data-arg=duck]');
      assert(await trainDuck.isDisabled());
      const radar = trainDuck.locator('../..').locator('.crew-radar');
      assert.equal(await radar.locator('dt').count(),6);
      assert.notEqual(await radar.locator('.current .crew-radar-area').getAttribute('style'),await radar.locator('.preview .crew-radar-area').getAttribute('style'));
      await page.screenshot({path:path.join(out,`${width}-crew-radar.png`)});
      await page.evaluate(() => {
        const run = window.__bb.game.staffRogue;
        run.save.coins=60;
        run.showHomePage('crew');
      });
      assert.match(await trainDuck.locator('../..').innerText(), /100% → 112%/);
      await trainDuck.click();
      assert.match(await trainDuck.locator('../..').innerText(), /112% → 124%/);
      assert(await trainDuck.isDisabled());
      await openPage('lobby');
      await openPage('shop');
      assert(await facility('pump').isDisabled());
      await page.evaluate(() => {
        const run = window.__bb.game.staffRogue;
        Object.assign(run.save,{coins:4000,cafe:true,pumpLevel:2});
        run.showHomePage('shop');
      });
      assert.match(await facility('pump').locator('..').locator('small').innerText(), /店铺 3 级/);
      assert.equal(await page.locator('.facility-cafe .facility-track .filled').count(),1);
      assert.equal(await page.locator('.shop-tier-track [aria-current] b').textContent(),'4');
      assert(await page.locator('[data-sr=renovate]').isDisabled());
      await page.evaluate(() => {
        const run = window.__bb.game.staffRogue;
        run.save.cleared = 2;
        run.save.bestStars = {0:3,1:2};
        run.showHomePage('shop');
      });
      await page.locator('[data-sr=renovate]').click();
      await page.locator('[data-sr=renovate]').click();
      await facility('pump').click();
      await facility('workshop').click();
      await facility('lounge').click();
      assert.equal(await page.locator('.shop-tier-track [aria-current] b').textContent(),'12');
      assert.equal(await page.locator('.facility-pump .facility-track .filled').count(),3);
      assert(await facility('pump').isDisabled());
      await page.reload();
      await lobby.waitFor();
      assert.equal(await lobby.locator('[data-sr=begin]').getAttribute('data-arg'),'2');
      assert.match(await lobby.locator('.lobby-store-info').innerText(),/上限 12 工位/);
      await openPage('crew');
      assert.match(await trainDuck.locator('../..').innerText(), /112% → 124%/);
      await openPage('lobby');
      await openPage('shop');
      const facilities = await page.evaluate(() => {
        const run = window.__bb.game.staffRogue;
        return {coins:run.save.coins,cap:run.tier.cap,pump:run.pumpBonus,
          cafe:run.facilityBonus('cafe'),wear:Number(run.orderWear().toFixed(4)),lounge:run.facilityBonus('lounge')};
      });
      assert.deepEqual(facilities,{coins:2450,cap:12,pump:36,cafe:10,wear:.0238,lounge:15});
      await page.screenshot({path:path.join(out,`${width}-facilities.png`)});
      await openPage('lobby');
      await openPage('levels');
      assert.equal(await page.locator('.level-next [data-sr=begin]').getAttribute('data-arg'),'2');
      assert.deepEqual(await page.locator('.level-stars').allTextContents(),['★★★','★★☆']);
      await page.screenshot({path:path.join(out,`${width}-level-progress.png`)});
      await page.locator('[data-sr=begin][data-arg="0"]').click();
      await page.evaluate(() => {
        const run = window.__bb.game.staffRogue;
        run.game.speed = 0;
        run.arrive();
        run.update(.05);
        run.bays[0].wear = .20;
        run.bank = 90;
      });
      await page.locator('[data-sr=staffing]').click();
      assert.equal(await page.locator('.sr-overlay [data-sr=expand]').count(),0);
      await page.locator('[data-sr=manageUnit][data-arg="1"]').click();
      assert.match(await page.locator('.crew-active-profile').innerText(), /112%/);
      assert.equal(await page.locator('.crew-active-profile .crew-radar .preview').count(),0);
      await page.evaluate(() => {window.orderBeforeSwap=window.__bb.game.staffRogue.bays[0].car;});
      await page.locator('[data-sr=assignUnit][data-arg="1"]').click();
      assert(await page.evaluate(() => {
        const [first,second]=window.__bb.game.staffRogue.bays;
        return first.unit===2&&second.unit===1&&first.car===window.orderBeforeSwap;
      }));
      await page.locator('[data-sr=manageClose]').click();
      assert.match(await page.locator('[data-slot="0"] [data-condition]').innerText(),/80%/);
      await page.locator('[data-sr=manage]').click();
      assert.equal(await page.locator('.sr-overlay [data-sr=manageUnit]').count(),0);
      assert.equal(await page.locator('.shop-condition.worn').getAttribute('value'),'80');
      const service = page.locator('[data-sr=service][data-arg="0"]');
      await service.click();
      await page.locator('[data-sr=cancelService][data-arg="0"]').click();
      assert.equal(await page.evaluate(() => window.__bb.game.staffRogue.bank),90);
      await service.click();
      await page.screenshot({path:path.join(out,`${width}-reservation.png`)});
      await page.locator('[data-sr=manageClose]').click();
      const maintenance = await page.evaluate(() => {
        const run = window.__bb.game.staffRogue, bay = run.bays[0];
        const car = bay.car;
        const tick = () => {
          if (run.mode==='pick') run.action('pick',run.offers[0]);
          run.update(.05);
        };
        tick();
        if (!car || bay.car!==car || !bay.serviceQueued || bay.serviceLeft) throw Error('保养中断了在洗订单');
        for(let i=0;i<1500&&!bay.serviceLeft;i++)tick();
        if(!bay.serviceLeft || bay.car) throw Error('订单结束后未停机保养');
        const wearAtStart=bay.wear;
        run.arrive();
        for(let i=0;i<30;i++)tick();
        if(bay.car||!bay.serviceLeft||bay.wear!==wearAtStart) throw Error('保养未完工就恢复接车');
        for(let i=0;i<100&&bay.serviceLeft;i++)tick();
        if(bay.serviceLeft||bay.wear!==0) throw Error('保养后状态未恢复');
        run.arrive();
        tick();
        return {served:run.served,services:run.shiftStats.services,spend:run.shiftStats.serviceSpend,
          reopened:!!bay.car};
      });
      assert.equal(maintenance.services,1);
      assert.equal(maintenance.spend,12);
      assert(maintenance.reopened);
      await page.locator('[data-sr=staffing]').click();
      await page.locator('[data-sr=manageUnit][data-arg="1"]').click();
      await page.locator('[data-sr=market][data-arg="1"]').click();
      await page.locator('[data-sr=manageClose]').click();
      assert(await page.evaluate(() => {
        const run=window.__bb.game.staffRogue;
        return run.marketer?.uid===1&&run.marketingRate>0&&run.bays.every(b=>b.unit!==1);
      }));
      assert.match(await page.locator('.se-roster [data-arg="1"]').innerText(), /揽客中/);
      await page.screenshot({path:path.join(out,`${width}-marketer.png`)});
      await page.locator('[data-sr=staffing]').click();
      await page.locator('[data-sr=market][data-arg="0"]').click();
      await page.locator('[data-sr=manageClose]').click();
      await page.evaluate(() => {
        const run=window.__bb.game.staffRogue;
        const employee=run.units.find(u=>u.uid===1);
        employee.stamina=90;
      });
      await page.locator('[data-sr=staffing]').click();
      assert.equal(await page.locator('.sr-overlay [data-sr=expand]').count(),0);
      await page.locator('[data-sr=manageUnit][data-arg="1"]').click();
      await page.getByRole('button',{name:'休息至满体力'}).click();
      await page.locator('[data-sr=manageClose]').click();
      assert(await page.evaluate(() => {
        const run=window.__bb.game.staffRogue, employee=run.units.find(u=>u.uid===1);
        run.update(.05);
        if(!employee.resting||employee.restUntil!==100||run.bays.some(b=>b.unit===1))return false;
        for(let i=0;i<40&&employee.resting;i++){
          if(run.mode==='pick')run.action('pick',run.offers[0]);
          run.update(.05);
        }
        return !employee.resting&&run.bays.some(b=>b.unit===1);
      }));
      assert.deepEqual(errors,[]);
      console.log(width, facilities, maintenance);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

verify().catch(error=>{console.error(error);process.exitCode=1;});
