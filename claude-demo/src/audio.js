// Synthesized sound: one-shot effects, looping tool sounds and a small procedural soundtrack.
import { Rng } from './util.js';

const PENTA = [0, 2, 4, 7, 9];
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

class Sound {
  constructor() {
    this.ctx = null;
    this.sfxOn = true;
    this.musicOn = true;
    this.loops = {};
    this.musicMode = null;
    this.rushLayer = false;
    this.last = {};
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = this.sfxOn ? 1 : 0;
    this.sfx.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.musicOn ? 0.2 : 0;
    this.musicLP = ctx.createBiquadFilter();
    this.musicLP.type = 'lowpass';
    this.musicLP.frequency.value = 5200;
    this.musicLP.connect(this.musicBus).connect(this.master);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    if (this.pendingMusic) this.startMusic(this.pendingMusic);
  }

  get ready() {
    return !!this.ctx;
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend();
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  setSfx(on) {
    this.sfxOn = on;
    if (this.sfx) this.sfx.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.03);
  }

  setMusic(on) {
    this.musicOn = on;
    if (this.musicBus) this.musicBus.gain.setTargetAtTime(on ? 0.2 : 0, this.ctx.currentTime, 0.1);
  }

  // Throttle repeated one-shots (returns false when called again too soon).
  gate(name, gap) {
    const now = performance.now();
    if (this.last[name] && now - this.last[name] < gap * 1000) return false;
    this.last[name] = now;
    return true;
  }

  // ---------------------------------------------------------------- primitives

  tone({ type = 'sine', f = 440, f2 = null, t = 0, dur = 0.15, vol = 0.2, attack = 0.004, dest = null, q = 0, lp = 0 }) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t0 = c.currentTime + t;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = o;
    if (lp) {
      const filt = c.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = lp;
      if (q) filt.Q.value = q;
      node.connect(filt);
      node = filt;
    }
    node.connect(g).connect(dest || this.sfx);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  hiss({ t = 0, dur = 0.2, vol = 0.2, type = 'bandpass', f = 1000, f2 = null, q = 1, attack = 0.005, dest = null }) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t0 = c.currentTime + t;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const filt = c.createBiquadFilter();
    filt.type = type;
    filt.frequency.setValueAtTime(f, t0);
    if (f2) filt.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    filt.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(filt).connect(g).connect(dest || this.sfx);
    s.start(t0, Math.random() * 1.5);
    s.stop(t0 + dur + 0.05);
  }

  bell(f, t = 0, vol = 0.16, dur = 0.7) {
    this.tone({ f, t, dur, vol, attack: 0.003 });
    this.tone({ f: f * 2.76, t, dur: dur * 0.45, vol: vol * 0.35, attack: 0.002 });
    this.tone({ f: f * 5.4, t, dur: dur * 0.2, vol: vol * 0.12, attack: 0.002 });
  }

  // ---------------------------------------------------------------- effects

  click() {
    this.tone({ f: 720, f2: 520, dur: 0.07, vol: 0.12 });
  }
  pop() {
    this.tone({ f: 880, f2: 320, dur: 0.09, vol: 0.14 });
  }
  ding(i = 0) {
    const n = 84 + PENTA[i % 5] + 12 * Math.floor(i / 5);
    this.bell(midi(Math.min(n, 103)), 0, 0.14);
  }
  coin(t = 0, vol = 0.07) {
    this.tone({ type: 'square', f: 987.8, t, dur: 0.06, vol, lp: 3200 });
    this.tone({ type: 'square', f: 1318.5, t: t + 0.055, dur: 0.22, vol, lp: 3200 });
  }
  coinTick() {
    if (!this.gate('coinTick', 0.035)) return;
    this.tone({ type: 'triangle', f: 1760 + Math.random() * 300, dur: 0.05, vol: 0.05 });
  }
  cash() {
    this.hiss({ f: 3000, dur: 0.05, vol: 0.12, q: 2 });
    this.hiss({ f: 2400, t: 0.06, dur: 0.05, vol: 0.12, q: 2 });
    this.bell(midi(88), 0.1, 0.13, 0.9);
    this.bell(midi(93), 0.16, 0.1, 0.9);
  }
  fanfare() {
    [72, 76, 79, 84].forEach((n, i) => this.tone({ type: 'triangle', f: midi(n), t: i * 0.085, dur: 0.32, vol: 0.13 }));
    [72, 76, 79, 83].forEach((n) => this.tone({ type: 'sine', f: midi(n + 12), t: 0.36, dur: 1.1, vol: 0.06, attack: 0.02 }));
    this.hiss({ type: 'highpass', f: 6000, t: 0.34, dur: 0.6, vol: 0.05 });
  }
  star(i) {
    this.bell(midi(88 + [0, 4, 7][i] || 0), 0, 0.13, 0.6);
    this.hiss({ type: 'highpass', f: 7000, dur: 0.18, vol: 0.04 });
  }
  levelUp() {
    [67, 72, 76, 79, 84, 88].forEach((n, i) => this.tone({ type: 'triangle', f: midi(n), t: i * 0.07, dur: 0.4, vol: 0.12 }));
    [79, 84, 88].forEach((n) => this.tone({ f: midi(n), t: 0.45, dur: 1.4, vol: 0.07, attack: 0.03 }));
  }
  treasure() {
    [84, 88, 91, 96, 100].forEach((n, i) => this.tone({ f: midi(n), t: i * 0.045, dur: 0.25, vol: 0.08 }));
  }
  peel() {
    this.hiss({ type: 'bandpass', f: 3200, f2: 600, q: 3, dur: 0.24, vol: 0.22 });
    this.tone({ f: 500, f2: 900, t: 0.2, dur: 0.08, vol: 0.12 });
  }
  scrape() {
    if (!this.gate('scrape', 0.06)) return;
    this.hiss({ type: 'bandpass', f: 1600 + Math.random() * 1400, q: 4, dur: 0.06, vol: 0.09 });
  }
  splat() {
    this.tone({ f: 260, f2: 80, dur: 0.14, vol: 0.18 });
    this.hiss({ type: 'lowpass', f: 900, dur: 0.12, vol: 0.12 });
  }
  crunch() {
    for (let i = 0; i < 3; i++) this.hiss({ type: 'bandpass', f: 500 + Math.random() * 900, q: 1.5, t: i * 0.03, dur: 0.07, vol: 0.16 });
  }
  chip() {
    if (!this.gate('chip', 0.08)) return;
    this.hiss({ type: 'bandpass', f: 900 + Math.random() * 700, q: 2, dur: 0.04, vol: 0.08 });
  }
  whoosh() {
    if (!this.gate('whoosh', 0.05)) return;
    this.hiss({ type: 'bandpass', f: 500, f2: 2600, q: 0.8, dur: 0.22, vol: 0.1 });
  }
  buzz() {
    if (!this.ctx) return;
    const c = this.ctx;
    const t0 = c.currentTime;
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = 210;
    const lfo = c.createOscillator();
    lfo.frequency.value = 42;
    const lg = c.createGain();
    lg.gain.value = 30;
    lfo.connect(lg).connect(o.frequency);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1400;
    o.connect(f).connect(g).connect(this.sfx);
    o.start(t0);
    lfo.start(t0);
    o.stop(t0 + 0.55);
    lfo.stop(t0 + 0.55);
  }
  honk() {
    this.tone({ type: 'square', f: 440, dur: 0.11, vol: 0.06, lp: 1400 });
    this.tone({ type: 'square', f: 554, dur: 0.11, vol: 0.05, lp: 1400 });
    this.tone({ type: 'square', f: 440, t: 0.16, dur: 0.16, vol: 0.06, lp: 1400 });
    this.tone({ type: 'square', f: 554, t: 0.16, dur: 0.16, vol: 0.05, lp: 1400 });
  }
  engine(up = true) {
    this.tone({ type: 'sawtooth', f: up ? 55 : 70, f2: up ? 95 : 140, dur: 0.9, vol: 0.07, lp: 420, attack: 0.05 });
    this.hiss({ type: 'lowpass', f: 300, dur: 0.8, vol: 0.06, attack: 0.05 });
  }
  happy() {
    this.tone({ f: 560, f2: 880, dur: 0.12, vol: 0.09 });
    this.tone({ f: 700, f2: 1100, t: 0.12, dur: 0.16, vol: 0.09 });
  }
  grumble() {
    this.tone({ type: 'triangle', f: 320, f2: 170, dur: 0.32, vol: 0.12 });
  }
  nope() {
    if (!this.gate('nope', 0.6)) return;
    this.tone({ type: 'triangle', f: 330, f2: 220, dur: 0.14, vol: 0.08 });
  }
  soften() {
    if (!this.gate('soften', 0.12)) return;
    this.hiss({ type: 'highpass', f: 4000, dur: 0.18, vol: 0.06 });
  }
  rushStart() {
    this.hiss({ type: 'bandpass', f: 300, f2: 5000, q: 0.7, dur: 0.6, vol: 0.18 });
    [72, 79, 84, 91].forEach((n, i) => this.tone({ type: 'sawtooth', f: midi(n), t: 0.05 + i * 0.05, dur: 0.3, vol: 0.05, lp: 3000 }));
  }
  bubbles() {
    if (!this.gate('bub', 0.05)) return;
    this.tone({ f: 900 + Math.random() * 1400, f2: 1800 + Math.random() * 1200, dur: 0.05, vol: 0.035 });
  }

  // ---------------------------------------------------------------- v7 water jet
  // Four separate beats so a spray reads as an action, not as a constant hiss: valve opens,
  // water lands on dirt, the splash breaks up, then the pressure falls away. Each is gated and
  // scaled by what the water actually did, so nothing fires on an empty car or machine-guns.

  /** Trigger down: a short valve hiss and a low pressure push. Quiet on the autopilot. */
  jetStart({ rush = false, auto = false } = {}) {
    if (!this.gate('jetStart', 0.14)) return;
    const k = auto ? 0.55 : 1;
    this.hiss({ type: 'highpass', f: 2200, f2: rush ? 6200 : 5000, dur: 0.1, vol: 0.075 * k, q: 0.7 });
    this.tone({ type: 'sine', f: rush ? 210 : 170, f2: rush ? 380 : 300, dur: 0.13, vol: 0.05 * k });
    if (rush) this.hiss({ type: 'bandpass', f: 900, f2: 3400, q: 0.8, dur: 0.16, vol: 0.05 * k });
  }

  /** Water hitting dirt, graded light / medium / heavy by the amount removed this frame. */
  jetHit(intensity) {
    if (!this.gate('jetHit', 0.085)) return;
    const w = Math.min(1, Math.max(0, intensity));
    const b = w < 0.34 ? 0 : w < 0.72 ? 1 : 2;
    this.hiss({ type: 'bandpass', f: 1100 + Math.random() * 700 + b * 420, q: 1.6 + b * 0.5, dur: 0.035 + b * 0.018, vol: 0.032 + b * 0.022 });
    if (b >= 1) this.tone({ type: 'sine', f: 250 + Math.random() * 60, f2: 120, dur: 0.07, vol: 0.035 + b * 0.016 });
    if (b === 2) this.hiss({ type: 'lowpass', f: 780, dur: 0.075, vol: 0.045 });
  }

  /** The splash that trails the impact: fine spray, plus one or two droplet pings when heavy. */
  splash(weight, rush = false) {
    if (!this.gate('splash', 0.07)) return;
    const w = Math.min(1, Math.max(0, weight));
    this.hiss({ type: 'highpass', f: 3800 + w * 1800, dur: 0.045 + w * 0.07, vol: 0.02 + w * 0.045, q: 0.6 });
    const n = w > 0.72 ? 2 : w > 0.34 ? 1 : 0;
    for (let i = 0; i < n; i++) {
      this.tone({ type: 'triangle', f: 1500 + Math.random() * 900, t: 0.012 * i, dur: 0.045, vol: 0.022 + w * 0.018 });
    }
    if (rush && w > 0.5) this.hiss({ type: 'highpass', f: 7000, t: 0.02, dur: 0.05, vol: 0.02 });
  }

  /** Trigger up: pressure falls away instead of the loop cutting off abruptly. */
  jetStop() {
    if (!this.gate('jetStop', 0.12)) return;
    this.hiss({ type: 'bandpass', f: 1900, f2: 620, q: 0.9, dur: 0.13, vol: 0.04 });
    this.tone({ type: 'sine', f: 300, f2: 165, dur: 0.1, vol: 0.022 });
  }

  // Coins landing in the wallet climb a scale while they keep coming in quick succession.
  coinChain() {
    const now = performance.now();
    this.chainN = now - (this.chainAt || 0) < 260 ? (this.chainN || 0) + 1 : 0;
    this.chainAt = now;
    if (!this.gate('coinChain', 0.028)) return;
    const n = Math.min(this.chainN, 18);
    const f = 1046.5 * Math.pow(2, (PENTA[n % 5] + 12 * Math.floor(n / 5)) / 12 / 1.5);
    this.tone({ type: 'triangle', f, dur: 0.09, vol: 0.06 });
    this.tone({ type: 'sine', f: f * 2, dur: 0.05, vol: 0.025 });
  }
  flowTick(n, tuned = false) {
    if (!this.gate('flow', tuned ? 0.055 : 0.07)) return;
    const f = midi(76 + PENTA[n % 5] + 12 * (Math.floor(n / 5) % 3));
    // v7 streaks tick more often, so each tick is lighter and grows gently with the streak.
    this.tone({ type: 'sine', f, dur: tuned ? 0.05 : 0.06, vol: tuned ? 0.03 + Math.min(0.018, n * 0.0004) : 0.05 });
  }
  milestone() {
    [79, 84, 88, 91].forEach((n, i) => this.tone({ type: 'triangle', f: midi(n), t: i * 0.05, dur: 0.22, vol: 0.09 }));
  }
  glint() {
    if (!this.gate('glint', 0.09)) return;
    this.tone({ f: 2600 + Math.random() * 1400, dur: 0.07, vol: 0.018 });
  }
  boom() {
    this.tone({ f: 110, f2: 38, dur: 0.45, vol: 0.32 });
    this.hiss({ type: 'lowpass', f: 700, f2: 120, dur: 0.4, vol: 0.18 });
  }
  bombBlast() {
    this.boom();
    for (let i = 0; i < 10; i++) this.tone({ f: 600 + Math.random() * 1600, f2: 1400 + Math.random() * 1600, t: 0.05 + i * 0.03, dur: 0.06, vol: 0.05 });
    this.hiss({ type: 'highpass', f: 3000, t: 0.05, dur: 0.6, vol: 0.08 });
  }
  clockTick(urgent) {
    this.tone({ type: 'square', f: urgent ? 1320 : 990, dur: 0.035, vol: urgent ? 0.05 : 0.03, lp: 2400 });
  }
  timeUp() {
    this.tone({ type: 'sawtooth', f: 440, f2: 330, dur: 0.35, vol: 0.08, lp: 1800 });
    this.tone({ type: 'sawtooth', f: 330, f2: 247, t: 0.32, dur: 0.5, vol: 0.08, lp: 1800 });
  }
  propUse() {
    this.hiss({ type: 'bandpass', f: 800, f2: 4000, q: 0.8, dur: 0.3, vol: 0.12 });
    [84, 91, 96].forEach((n, i) => this.tone({ f: midi(n), t: i * 0.05, dur: 0.18, vol: 0.07 }));
  }

  // ---------------------------------------------------------------- tool loops

  loop(name) {
    if (!this.ctx) return null;
    if (this.loops[name]) return this.loops[name];
    const c = this.ctx;
    const out = c.createGain();
    out.gain.value = 0.0001;
    out.connect(this.sfx);
    const L = { out, nodes: [] };
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    if (name === 'water') {
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1900;
      bp.Q.value = 0.7;
      const g1 = c.createGain();
      g1.gain.value = 0.55;
      src.connect(bp).connect(g1).connect(out);
      const src2 = c.createBufferSource();
      src2.buffer = this.noise;
      src2.loop = true;
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 520;
      const g2 = c.createGain();
      g2.gain.value = 0.2;
      src2.connect(lp).connect(g2).connect(out);
      src2.start(0, 0.7);
      L.bp = bp;
      L.low = g2;
      L.nodes.push(src2);
    } else if (name === 'foam') {
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1300;
      src.connect(lp).connect(out);
      L.bp = lp;
    } else if (name === 'polish') {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = 92;
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 520;
      const g = c.createGain();
      g.gain.value = 0.5;
      o.connect(lp).connect(g).connect(out);
      o.start();
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1300;
      const g2 = c.createGain();
      g2.gain.value = 0.25;
      src.connect(bp).connect(g2).connect(out);
      L.osc = o;
      L.nodes.push(o);
    }
    src.start(0, Math.random());
    L.nodes.push(src);
    this.loops[name] = L;
    return L;
  }

  loopLevel(name, vol, p = {}) {
    const L = vol > 0 ? this.loop(name) : this.loops[name];
    if (!L) return;
    const t = this.ctx.currentTime;
    // v7 asks for a softer fade-in/out so starting and stopping never click.
    const soft = !!p.soft;
    L.out.gain.setTargetAtTime(Math.max(0.0001, vol), t, vol > 0 ? (soft ? 0.06 : 0.03) : (soft ? 0.12 : 0.06));
    if (name === 'water' && L.bp) {
      // v1-v6 pass no intensity: exactly the old two/three-state sound. v7 passes a continuous
      // 0..1 contact strength so the hiss brightens and thickens with what the jet is removing.
      const intensity = Math.min(1, Math.max(0, p.intensity || 0));
      const base = p.dirty ? 1250 : p.rush ? 2600 : 1900;
      L.bp.frequency.setTargetAtTime(base + intensity * 900, t, soft ? 0.08 : 0.05);
      L.low.gain.setTargetAtTime((p.dirty ? 0.55 : 0.18) + intensity * 0.2, t, soft ? 0.08 : 0.05);
    }
    if (name === 'polish' && L.osc) L.osc.frequency.setTargetAtTime(88 + (p.speed || 0) * 60, t, 0.08);
  }

  stopLoops() {
    for (const k of Object.keys(this.loops)) this.loopLevel(k, 0);
  }

  // ---------------------------------------------------------------- music

  startMusic(mode) {
    if (!this.ctx) {
      this.pendingMusic = mode;
      return;
    }
    if (this.musicMode === mode) return;
    this.musicMode = mode;
    if (!this.seqTimer) {
      this.bpm = 100;
      this.step = 0;
      this.nextT = this.ctx.currentTime + 0.1;
      this.song = makeSong(new Rng(20261020));
      this.seqTimer = setInterval(() => this.schedule(), 25);
    }
  }

  setRushMusic(on) {
    this.rushLayer = on;
    if (this.musicLP) this.musicLP.frequency.setTargetAtTime(on ? 9000 : 5200, this.ctx.currentTime, 0.2);
  }

  schedule() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const spb = 60 / this.bpm / 4; // seconds per 16th
    if (this.nextT < this.ctx.currentTime - 0.2) this.nextT = this.ctx.currentTime + 0.05;
    while (this.nextT < this.ctx.currentTime + 0.14) {
      this.playStep(this.step, this.nextT);
      this.nextT += spb;
      this.step = (this.step + 1) % (16 * 16);
    }
  }

  playStep(step, t) {
    const song = this.song;
    const bar = Math.floor(step / 16) % 16;
    const s = step % 16;
    const chord = song.chords[bar % 4];
    const dest = this.musicLP;
    const shift = this.musicMode === 'shift';
    const rel = t - this.ctx.currentTime;
    // bass
    if (s === 0 || s === 8 || (s === 14 && bar % 2)) {
      const n = s === 14 ? chord[0] + 7 - 12 : chord[0] - 12;
      this.tone({ type: 'triangle', f: midi(n), t: rel, dur: 0.38, vol: 0.5, dest, lp: 900 });
    }
    // comping chord
    if (s === 0 || s === 6 || (shift && s === 10)) {
      for (const n of chord.slice(1)) this.tone({ type: 'triangle', f: midi(n + 12), t: rel, dur: 0.45, vol: 0.09, dest, attack: 0.01 });
    }
    // melody (marimba)
    const phrase = song.form[bar] === 'A' ? song.A : song.B;
    const note = phrase[(bar % 4) * 8 + s / 2];
    if (s % 2 === 0 && note) {
      const f = midi(note + (this.rushLayer ? 12 : 0));
      this.tone({ f, t: rel, dur: 0.32, vol: 0.32, dest });
      this.tone({ f: f * 4, t: rel, dur: 0.08, vol: 0.06, dest });
    }
    if (shift) {
      if (s === 0 || s === 8) this.tone({ f: 120, f2: 48, t: rel, dur: 0.16, vol: 0.55, dest });
      if (s === 4 || s === 12) this.hiss({ type: 'bandpass', f: 1800, q: 0.8, t: rel, dur: 0.09, vol: 0.12, dest });
      if (s % 2 === 0) this.hiss({ type: 'highpass', f: 7000, t: rel, dur: 0.03, vol: s % 4 === 2 ? 0.1 : 0.05, dest });
      if (this.rushLayer && s % 2 === 1) this.hiss({ type: 'highpass', f: 9000, t: rel, dur: 0.02, vol: 0.06, dest });
    }
  }
}

// A tiny generated lo-fi tune: I–vi–ii–V with a marimba melody in A A B A form.
function makeSong(rng) {
  const chords = [
    [60, 64, 67, 71],
    [57, 60, 64, 67],
    [62, 65, 69, 72],
    [55, 59, 62, 65],
  ];
  const scale = [72, 74, 76, 79, 81, 84, 86];
  const phrase = () => {
    const out = [];
    let idx = 2;
    for (let bar = 0; bar < 4; bar++) {
      for (let k = 0; k < 8; k++) {
        if (rng.chance(k % 2 ? 0.55 : 0.25)) {
          out.push(0);
          continue;
        }
        idx = Math.max(0, Math.min(scale.length - 1, idx + rng.int(-2, 2)));
        out.push(scale[idx]);
      }
    }
    return out;
  };
  return { chords, A: phrase(), B: phrase(), form: ['A', 'A', 'A', 'A', 'A', 'A', 'A', 'A', 'B', 'B', 'B', 'B', 'A', 'A', 'A', 'A'] };
}

export const sound = new Sound();
