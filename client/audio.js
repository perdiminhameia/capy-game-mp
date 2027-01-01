import { placeOf } from '/shared/config.js';

const FIREWORKS = [0.3, 2.2, 4.0, 6.4, 8.8, 11.6, 14.4, 17];   // seconds after the beach's ending
// A little original farm dance in 3/4, at 230 ms per beat, with a final held chord.
const FARM_DANCE = [
  [0, 392], [1, 494], [2, 440], [3, 392], [4, 330], [5, 392],
  [6, 440], [7, 523], [8, 494], [9, 440], [10, 392], [11, 330],
  [12, 349], [13, 440], [14, 523], [15, 494], [16, 440], [17, 349],
  [18, 392], [19, 494], [20, 587], [21, 523], [22, 494], [23, 392],
  [24, 330], [25, 392], [26, 440], [27, 494], [28, 392], [29, 330],
  [30, 349], [31, 440], [32, 494], [33, 523], [34, 440], [35, 349],
  [36, 392], [37, 494], [38, 440], [39, 392], [40, 330], [41, 294],
  [42, 330], [43, 392], [44, 494], [45, 440], [46, 392], [47, 330],
  [48, 392], [51, 330], [54, 262], [57, 262],
];

export class Audio {
  constructor() {
    this.muted = localStorage.getItem('muted') === '1';
    this.last = {};
    this.place = 'spring';
    this.lastCall = -Infinity;
    this.later = [];
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) {
        this.stopParty();
        this.ctx.suspend().catch(() => {});
      } else this.resume();
    });
    // iOS can put the context in an interrupted state after calls and app switching.
    document.addEventListener('pointerdown', () => this.resume());
    document.addEventListener('touchstart', () => this.resume(), { passive: true });
  }
  unlock() {
    try {
      this.ctx ||= new (window.AudioContext || window.webkitAudioContext)();
      this.startAmbience();
      this.resume();
    } catch { /* Audio is optional. */ }
  }
  resume() {
    if (this.ctx && !this.muted && !document.hidden && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }
  setPlace(place) {
    if (this.place === place) return;
    this.place = place;
    this.last = {};
    this.cartX = undefined;
    this.streak = this.streakAt = 0;
    this.later.forEach(clearTimeout); // the party stays at the place where it was
    this.later = [];
    if (!this.ctx) return;
    try { this.noise?.stop(); } catch { /* The first context may never have started. */ }
    this.noise = null;
    this.effects?.disconnect(); // no notes still on their way from the place we left
    this.effects = null;
    clearInterval(this.springs);
    try { this.startAmbience(); } catch { /* Audio is optional. */ }
  }
  startAmbience() {
    if (this.noise) return;
    const c = this.ctx, beach = this.place === 'summer', farm = this.place === 'autumn';
    this.effects = c.createGain();
    this.effects.connect(c.destination);
    const buffer = c.createBuffer(1, c.sampleRate * (beach || farm ? 13 : 3), c.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      const t = 2 * Math.PI * i / samples.length;
      const swell = beach || farm ? 0.2 + 0.8 * (0.5 - 0.5 * Math.cos(2 * t + 0.6 * Math.sin(t))) ** 2 : 1;
      samples[i] = (Math.random() * 2 - 1) * swell;
    }
    const noise = this.noise = c.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = beach ? 630 : farm ? 1100 : 320;
    const gain = this.ambienceGain = c.createGain();
    this.ambienceVolume = beach ? 0.022 : farm ? 0.006 : 0.004;
    gain.gain.value = this.muted ? 0 : this.ambienceVolume;
    noise.connect(filter).connect(gain).connect(c.destination);
    noise.start();
    if (farm) this.springs = setInterval(() => this.tone(196, 0.32, 0.004, 0, 'triangle'), 12000);
    else if (!beach) this.springs = setInterval(() => {
      const notes = [220, 247, 294, 330, 370];
      this.tone(notes[Math.floor(Math.random() * notes.length)], 0.65, 0.006);
    }, 3500);
  }
  nearVendor(S, player, now) {
    if (this.place !== 'summer' || !this.playing || now - this.lastCall < 27000) return;
    for (const id in S.movers) {
      const p = S.movers[id];
      if (placeOf(S).stations[id]?.type !== 'vendor' || Math.hypot(player.x - p.x, player.z - p.z) > 4.6) continue;
      this.lastCall = now;
      this.tone(593, 0.22, 0.012);
      this.tone(704, 0.26, 0.009, 0.15);
      this.tone(527, 0.33, 0.008, 0.33);
      break;
    }
  }
  syncTrip(S) {
    if (S.trip && !this.inTrip) this.stopParty();
    this.inTrip = !!S.trip;
  }
  nearCart(S, player, now) {
    const cart = this.place === 'autumn' && S.feasts?.festa;
    if (!cart || !['toOven', 'toTable'].includes(cart.st)) { this.cartX = undefined; return; }
    const rolling = this.cartX !== undefined && Math.abs(cart.x - this.cartX) > 0.0001;
    this.cartX = cart.x;
    if (rolling && player && Math.hypot(player.x - cart.x, player.z) <= 5 && now - (this.last.wheel ?? -Infinity) >= 500 && this.playing) {
      this.last.wheel = now;
      this.tone(150, 0.08, 0.004, 0, 'triangle');
    }
  }
  // Cancel the whole party, including Web Audio nodes that were scheduled a little ahead.
  stopParty() {
    this.later.forEach(clearTimeout);
    this.later = [];
    if (!this.ctx || !this.effects) return;
    this.effects.disconnect();
    this.effects = this.ctx.createGain();
    this.effects.connect(this.ctx.destination);
  }
  get playing() { return this.ctx?.state === 'running' && !this.muted && !document.hidden; }
  toggle() {
    this.muted = !this.muted;
    localStorage.setItem('muted', this.muted ? '1' : '0');
    if (this.ambienceGain) this.ambienceGain.gain.value = this.muted ? 0 : this.ambienceVolume;
    if (this.ctx) {
      if (this.muted) { this.stopParty(); this.ctx.suspend().catch(() => {}); }
      else this.resume();
    }
    return this.muted;
  }
  // `hold`: seconds at full volume before it fades.
  tone(frequency = 440, duration = 0.12, volume = 0.035, delay = 0, type = 'sine', hold = 0) {
    if (!this.playing || !this.effects) return;
    const c = this.ctx, time = c.currentTime + delay;
    const oscillator = c.createOscillator(), gain = c.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, time);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + 0.01);
    if (hold) gain.gain.setValueAtTime(volume, time + hold);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    oscillator.connect(gain).connect(this.effects);
    oscillator.start(time);
    oscillator.stop(time + duration + 0.01);
  }
  // A breath of noise through a filter that may slide: sizzling and fireworks. `crackle`: single sparks instead of a smooth hiss.
  hiss(duration, volume, { type = 'highpass', from = 3000, to = from, crackle = false, delay = 0, attack = 0.02 } = {}) {
    if (!this.playing || !this.effects) return;
    const c = this.ctx, time = c.currentTime + delay, kind = crackle ? 'sparks' : 'smooth';
    this.noises ||= {};
    if (!this.noises[kind]) {
      const buffer = this.noises[kind] = c.createBuffer(1, c.sampleRate, c.sampleRate), samples = buffer.getChannelData(0);
      for (let i = 0, spark = 0; i < samples.length; i++) {
        spark = Math.random() < 0.0012 ? 1 : spark * 0.992;
        samples[i] = (Math.random() * 2 - 1) * (crackle ? 0.25 + 2 * spark : 1);
      }
    }
    const source = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain();
    source.buffer = this.noises[kind];
    source.loop = true;
    filter.type = type;
    filter.frequency.setValueAtTime(from, time);
    filter.frequency.exponentialRampToValueAtTime(to, time + duration);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    source.connect(filter).connect(gain).connect(this.effects);
    source.start(time, Math.random() * 0.5);
    source.stop(time + duration + 0.01);
  }
  // The truck's "bip bip": the loudest sound of the game, the same all over the beach, as people wait for it.
  honk() {
    for (const delay of [0, 0.24]) {
      this.tone(740, 0.17, 0.055, delay, 'square', 0.12);
      this.tone(932, 0.17, 0.045, delay, 'square', 0.12);
    }
  }
  // Another piece of the sandcastle: pat, pat, and a little rise.
  piece() {
    for (const delay of [0, 0.13]) this.hiss(0.1, 0.03, { type: 'lowpass', from: 900, to: 300, delay });
    [523, 659, 784].forEach((note, i) => this.tone(note, 0.22, 0.03, 0.26 + i * 0.09));
  }
  wood() { this.tone(220, 0.12, 0.018, 0, 'triangle'); }
  ding(full = false) { this.tone(1047, 0.45, full ? 0.019 : 0.014); this.tone(2094, 0.25, full ? 0.008 : 0.004); }
  bell() {
    for (const delay of [0, 0.28, 0.56]) {
      this.tone(1047, 0.48, 0.055, delay, 'sine');
      this.tone(1568, 0.33, 0.045, delay, 'triangle');
    }
  }
  feast() { [523, 659, 784].forEach((n, i) => this.tone(n, 0.55, 0.012, i * 0.06, 'triangle')); }
  accordion(frequency, duration, volume) {
    if (!this.playing || !this.effects) return;
    const c = this.ctx, time = c.currentTime, filter = c.createBiquadFilter(), gain = c.createGain();
    filter.type = 'lowpass'; filter.frequency.value = 1450;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + 0.09);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    filter.connect(gain).connect(this.effects);
    for (const detune of [-4, 4]) {
      const osc = c.createOscillator(); osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(frequency * 2 ** (detune / 1200), time);
      osc.connect(filter); osc.start(time); osc.stop(time + duration + 0.01);
    }
  }
  farmDance() {
    this.later.forEach(clearTimeout);
    this.later = FARM_DANCE.map(([beat, pitch]) => setTimeout(() => {
      this.accordion(pitch, beat >= 48 ? 0.65 : 0.19, 0.0035);
      if (beat % 3 === 0) {
        const root = [131, 175, 196, 131][Math.floor(beat / 12) % 4];
        this.accordion(root, 0.36, 0.0025);
        this.accordion(root * 1.5, 0.36, 0.0015);
      }
    }, beat * 230));
  }
  sizzle() { this.hiss(0.9, 0.012, { from: 3800, crackle: true, attack: 0.08 }); }
  // Soft rockets while the sky is lit: a whoosh going up and a little sparkle.
  fireworks() {
    this.later.forEach(clearTimeout);
    this.later = FIREWORKS.map((at, i) => setTimeout(() => {
      this.hiss(0.8, 0.02, { type: 'bandpass', from: 350, to: 2200, attack: 0.5 });
      this.hiss(0.7, 0.012, { from: 2500, crackle: true, delay: 0.85 });
      this.tone([1047, 1319, 1175, 1568][i % 4], 0.5, 0.007, 0.85);
    }, at * 1000));
  }
  // What has a sound of its own.
  special(event) {
    const station = this.place === 'autumn' ? placeOf({ place: this.place }).stations[event.at] : null;
    const sound = event.e === 'made' && station?.type === 'bench' ? 'wood' : event.e === 'made' && event.at === 'festa' && this.place === 'autumn' ? 'fullDing' : event.e === 'made' && station?.type === 'oven' ? 'ding' : (event.e === 'bell' || event.e === 'feast') && this.place === 'autumn' ? event.e : event.e === 'honk' || event.e === 'piece' ? event.e : event.e === 'made' && (event.at === 'grill' || event.at === 'fryer') ? 'sizzle'
      : event.e === 'done' && this.place === 'summer' ? 'fireworks' : event.e === 'done' && this.place === 'autumn' ? 'farmDance' : null;
    if (!sound) return false;
    if (!this.playing || (event.e === 'done' && this.inTrip)) return true;
    const now = performance.now();
    if (now - (this.last[sound] || -Infinity) >= 900) {
      this.last[sound] = now;
      if (sound === 'fullDing') this.ding(true);
      else this[sound]();
    }
    return true;
  }
  events(events, pid) {
    // Handle local events first so a simultaneous helper cannot suppress them.
    const ordered = [...events].sort((a, b) => Number(b.pid === pid) - Number(a.pid === pid));
    for (const event of ordered) {
      if (event.e === 'trip' || event.e === 'arrive') this.stopParty();
      if (this.special(event)) continue;
      const now = performance.now();
      const local = event.pid === pid;
      const key = `${event.e}:${local ? 'local' : 'other'}`;
      if (now - (this.last[key] || -Infinity) < 150) continue;
      this.last[key] = now;
      if (event.e === 'pick' || event.e === 'put') {
        this.streak = now - (this.streakAt || 0) < 650 ? Math.min(6, (this.streak || 0) + 1) : 0;
        this.streakAt = now;
      }
      let frequency = { pick: 520, put: 420, toss: 300, serve: 660, pay: 780, collect: 840, unlock: 550, upgrade: 620, emote: 700, trip: 392, arrive: 494 }[event.e];
      if (!frequency) continue;
      if (event.e === 'pick' || event.e === 'put') frequency *= 1 + this.streak * 0.06;
      const travel = event.e === 'trip' || event.e === 'arrive';
      const volume = travel ? 0.022 : event.hid || (event.pid && !local) ? 0.015 : 0.035;
      this.tone(frequency, travel ? 0.25 : 0.14, volume);
      if (travel) {
        this.tone(event.e === 'arrive' ? 659 : 466, 0.29, volume * 0.8, 0.14);
        if (event.e === 'arrive') this.tone(784, 0.42, volume * 0.7, 0.31);
      }
      if (event.e === 'upgrade') this.tone(frequency * 1.5, 0.3, volume, 0.12);
      if (event.e === 'unlock') {
        this.tone(frequency * 1.25, 0.2, volume, 0.12);
        this.tone(frequency * 1.5, 0.25, volume, 0.24);
        this.tone(frequency * 2, 0.5, volume * 0.8, 0.38);
      }
    }
  }
}
