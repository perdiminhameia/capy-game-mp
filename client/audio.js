export class Audio {
  constructor() {
    this.muted = localStorage.getItem('muted') === '1';
    this.last = {};
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend();
      else this.resume();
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
  startAmbience() {
    if (this.ambience) return;
    const c = this.ctx;
    const buffer = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const noise = c.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    const gain = c.createGain();
    gain.gain.value = 0.004;
    noise.connect(filter).connect(gain).connect(c.destination);
    noise.start();
    this.ambience = setInterval(() => {
      if (this.ctx.state !== 'running' || this.muted || document.hidden) return;
      const notes = [220, 247, 294, 330, 370];
      this.tone(notes[Math.floor(Math.random() * notes.length)], 0.65, 0.006);
    }, 3500);
  }
  toggle() {
    this.muted = !this.muted;
    localStorage.setItem('muted', this.muted ? '1' : '0');
    if (this.ctx) {
      if (this.muted) this.ctx.suspend();
      else this.resume();
    }
    return this.muted;
  }
  tone(frequency = 440, duration = 0.12, volume = 0.035, delay = 0) {
    if (!this.ctx || this.muted || document.hidden || this.ctx.state !== 'running') return;
    const c = this.ctx, time = c.currentTime + delay;
    const oscillator = c.createOscillator(), gain = c.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(frequency, time);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    oscillator.connect(gain).connect(c.destination);
    oscillator.start(time);
    oscillator.stop(time + duration + 0.01);
  }
  events(events, pid) {
    // Handle local events first so a simultaneous helper cannot suppress them.
    const ordered = [...events].sort((a, b) => Number(b.pid === pid) - Number(a.pid === pid));
    for (const event of ordered) {
      const now = performance.now();
      const local = event.pid === pid;
      const key = `${event.e}:${local ? 'local' : 'other'}`;
      if (now - (this.last[key] || -Infinity) < 150) continue;
      this.last[key] = now;
      if (event.e === 'pick' || event.e === 'put') {
        this.streak = now - (this.streakAt || 0) < 650 ? Math.min(6, (this.streak || 0) + 1) : 0;
        this.streakAt = now;
      }
      let frequency = { pick: 520, put: 420, toss: 300, serve: 660, pay: 780, collect: 840, unlock: 550, upgrade: 620, emote: 700 }[event.e];
      if (!frequency) continue;
      if (event.e === 'pick' || event.e === 'put') frequency *= 1 + this.streak * 0.06;
      const volume = event.hid || (event.pid && !local) ? 0.015 : 0.035;
      this.tone(frequency, 0.14, volume);
      if (event.e === 'upgrade') this.tone(frequency * 1.5, 0.3, volume, 0.12);
      if (event.e === 'unlock') {
        this.tone(frequency * 1.25, 0.2, volume, 0.12);
        this.tone(frequency * 1.5, 0.25, volume, 0.24);
        this.tone(frequency * 2, 0.5, volume * 0.8, 0.38);
      }
    }
  }
}
