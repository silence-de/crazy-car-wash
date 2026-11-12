import { Run } from './rogue.js';
import { V7 } from './rogue-tuning.js';
import { CARS } from './config.js';
import { NEIGHBORS, selectedEquipment, wishMet } from './community-data.js';

// Reuses the wash actions and feedback; scripted requests replace the endless survival clock.
export class CommunityRun extends Run {
  constructor(scene, contract, state, hooks) {
    super(scene, V7);
    this.contract = contract;
    this.chapterState = state;
    this.hooks = hooks;
    this.order = [];
    this.spawned = 0;
    this.equipment = selectedEquipment(state);
    this.found = new Set();
  }

  setup() {
    const sc = this.sc;
    sc.timed = false;
    sc.tutorial = false;
    sc.timeLeft = 0;
    sc.challenge = null;
    sc.mods = {};
    // WashScene's legacy untimed-day completion must not race the chapter result.
    sc.pending = [{ community: true }];
    sc.total = this.contract.cars.length;
    sc.plan = { timed: false, time: 0, stars: [0, 0, 0], goal: 0 };
    sc.ui.setTimer(false, 0, 0);
    sc.ui.setGoal(null, 0);
    sc.stats = { ...sc.stats, waterR: 28, waterRate: 7.5, foamR: 30, foamRate: 3.4, scraperR: 18, blade: 1, polishR: 34, polishRate: 3.4, rushTime: 6, rushFill: 1 };
    this.hud();
  }

  progress() { return this.sc.served / this.contract.cars.length; }
  queueDrain() { return 0; }
  carsToPick() { return null; }
  hud() {
    if (!this.contract) return;
    this.sc.ui.setDay(this.contract.number || '街坊', 0, 0, 0, this.contract.number ? '单' : '委托');
    this.sc.ui.setPerks([], `${this.equipment.icon} ${this.equipment.name} · 工具自动切换`);
    this.hooks?.hud(this);
  }

  makeCustomer(index) {
    const def = this.contract.cars[index];
    const n = NEIGHBORS[def.owner];
    return {
      id: index + 1, communityId: def.id, owner: def.owner, type: def.type,
      species: n.species, name: `${n.name} · ${n.role}`, color: n.color,
      paint: { orange: '#F49AC0', chi: '#67C2EE', chen: '#F3E2C2', man: '#6ED3A3' }[def.owner],
      golden: false, plan: structuredClone(def.plan), price: CARS[def.type].price,
      patience: 999, patience0: 999, request: def.id === 'chi-delivery' ? { id: 'community-urgent', label: '想先出发' } : null,
      boss: false, lost: null, line: def.line, bonus: 0,
      seed: 81000 + index * 131 + [...this.contract.id].reduce((a, c) => a + c.charCodeAt(0), 0),
    };
  }

  arrivals() {
    const sc = this.sc;
    if (!this.spawned) {
      sc.addToQueue(this.makeCustomer(0));
      this.spawned = 1;
      return;
    }
    if (this.contract.id === 'deliveries' && this.spawned === 1 && sc.state === 'washing' && sc.washT >= 3) {
      for (let i = 1; i < this.contract.cars.length; i++) sc.addToQueue(this.makeCustomer(i));
      this.spawned = this.contract.cars.length;
      sc.ui.toast('点右侧阿驰的头像，指定他下一位洗车', 'gold', 4200);
    } else if (sc.state === 'idle' && !sc.queue.length && this.spawned < this.contract.cars.length) {
      sc.addToQueue(this.makeCustomer(this.spawned++));
    }
  }

  sprayMods() { return { r: this.equipment.radius, rate: this.equipment.power }; }
  autoTool(x, y, dt) {
    const car = this.sc.car;
    const [cx,cy] = this.sc.toCar(x,y);
    const r = this.sc.stats.waterR / this.sc.carScale;
    const nearbyObject = car.objects.some(o => car.blocking(o) && Math.hypot(o.x-cx,o.y-cy) < r + o.r);
    if (car.dull && !nearbyObject) {
      let dull = false, blocked = false;
      for (const i of car.g.cells) {
        const [px,py] = car.cellXY(i);
        if ((px-cx)**2 + (py-cy)**2 > r*r) continue;
        if (car.dull.amt[i] > .02) dull = true;
        if (car.mud.ratio(i) > .3 || car.film.ratio(i) > .3 || car.foam.amt[i] > .3) blocked = true;
      }
      if (dull && !blocked) {
        if (this.sc.tool !== 'polisher') this.sc.setTool('polisher');
        return;
      }
    }
    super.autoTool(x, y, dt);
  }
  onWater() {} // No draft cards or random splash bonuses in a neighborhood request.
  onCarReady() {
    this.hooks.carReady?.();
    this.hud();
    if (this.sc.cur.communityId === 'chen-vintage' && this.chapterState.ticket) {
      this.sc.ui.setLine('你找回的那张票根，我今晚也带上了。');
    }
  }
  canFinish() {
    // Give a revealed ticket its normal 0.6s collection beat before the finale kills objects.
    return !this.sc.car.objects.some(o => o.kind === 'treasure' && o.id === 'ticket' && !o.dead);
  }
  update(dt) {
    super.update(dt);
    for (const id of this.sc.res.found) this.found.add(id);
    if (this.sc.state === 'washing') this.hooks.hud(this);
  }
  afterCar(c) {
    if (this.ended || this.order.includes(c.communityId)) return;
    this.order.push(c.communityId);
    if (this.contract.id === 'deliveries' && c.communityId === 'chi-delivery' && wishMet('deliveries', [...this.order, 'chen-wait'])) {
      this.sc.ui.toast('阿驰：“谢谢你让我先走，饭还是热的！”', 'gold', 3500);
    }
    this.hud();
    if (this.order.length === this.contract.cars.length) this.end(true);
  }
  end() {
    if (this.ended) return;
    this.ended = true;
    this.sc.closing = true;
    this.sc.pointerUp();
    this.hooks.complete({ order: this.order, found: [...this.found], income: this.sc.earned, elapsed: this.sc.time });
  }
}
