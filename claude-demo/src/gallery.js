// Developer gallery: every vehicle clean and dirty, plus every customer expression.
import { buildCar } from './carArt.js';
import { WashCar } from './dirt.js';
import { drawAvatar } from './avatar.js';
import { CARS, PAINTS, SPECIES, SPECIES_ORDER } from './config.js';

const carsEl = document.getElementById('cars');
const S = 0.62;
let seed = 11;
for (const id of Object.keys(CARS)) {
  const paint = PAINTS[CARS[id].paints[seed % CARS[id].paints.length]];
  for (const dirty of [false, true]) {
    const sp = SPECIES_ORDER[seed % SPECIES_ORDER.length];
    const m = buildCar(id, { paint, species: sp, speciesColor: SPECIES[sp].colors[0], golden: id === 'limo' && dirty });
    const card = document.createElement('div');
    card.className = 'card';
    const c = document.createElement('canvas');
    const dpr = 2;
    c.width = m.cw * S * dpr;
    c.height = m.ch * S * dpr;
    c.style.width = `${m.cw * S}px`;
    c.style.height = `${m.ch * S}px`;
    const ctx = c.getContext('2d');
    ctx.setTransform(S * dpr, 0, 0, S * dpr, (m.cw / 2) * S * dpr, (m.ch / 2) * S * dpr);
    if (!dirty) {
      m.drawBase(ctx);
      if (m.drawOverlay) m.drawOverlay(ctx, 0, 'happy');
    } else {
      const t0 = performance.now();
      const car = new WashCar(m, { mud: 1, stickers: 3, poop: 2, oil: 1, caked: 3, leaves: 5, ladybugs: 2, dull: id === 'limo', treasures: [{ id: 'coin', value: 5 }] }, seed * 31, S * dpr);
      const ms = performance.now() - t0;
      car.update(0.016, 0);
      car.render(ctx, 0, 'idle');
      card.title = `${ms.toFixed(0)} ms`;
      card.dataset.ms = ms.toFixed(0);
    }
    card.appendChild(c);
    const label = document.createElement('div');
    label.textContent = `${CARS[id].name}${dirty ? ' · 脏' : ''}${card.dataset.ms ? ` · ${card.dataset.ms}ms` : ''}`;
    card.appendChild(label);
    carsEl.appendChild(card);
    seed++;
  }
}

const av = document.getElementById('avatars');
for (const sp of SPECIES_ORDER) {
  for (const expr of ['idle', 'happy', 'wow', 'wait', 'angry', 'shock']) {
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 96;
    c.style.width = '72px';
    drawAvatar(c.getContext('2d'), sp, SPECIES[sp].colors[0], expr, 96);
    const card = document.createElement('div');
    card.className = 'card';
    card.appendChild(c);
    const label = document.createElement('div');
    label.textContent = `${SPECIES[sp].name}·${expr}`;
    label.style.fontSize = '11px';
    card.appendChild(label);
    av.appendChild(card);
  }
}
