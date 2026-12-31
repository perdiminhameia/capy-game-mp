// Playback of server snapshots. Snapshots arrive at uneven moments, so they are placed on the simulation's own clock
// (S.time) and played a little in the past. Everything shown at one moment (positions, counts, events) belongs together.
const TICK = 24;            // simulation steps per second; S.time is rounded, whole steps are not
const LOST = 0.6;           // seconds of difference beyond which playback jumps instead of catching up
const PAUSED = 1.5;         // seconds without a drawn frame: the page was hidden
const MAX_FRAMES = 40;
const MAX_MISSED = 200;
const JUMP = 5;             // metres: a mover farther from itself than this is shown where it was, never slid across

export function angle(a, b, t) {
  return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
}

// `a` is what is shown, on its way to where `b` will have it.
function between(a, b, t) {
  if (!b) return a;
  return { ...a, x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, ry: angle(a.ry || 0, b.ry || 0, t) };
}

export class Interpolator {
  constructor(delay = 0.15) {
    this.delay = delay;
    this.reset();
  }

  reset() {
    this.frames = [];       // [{S, at, events}], `at` in simulation seconds
    this.play = null;       // the simulation time being shown
    this.offset = null;     // simulation clock minus local clock, as of the quickest recent snapshots
    this.lastView = null;
    this.missed = [];       // events of frames that were never shown
  }

  push(S, events = [], now = performance.now()) {
    now /= 1000;
    const last = this.frames.at(-1);
    let at = S.time;
    if (last) {
      const ticks = Math.round((S.time - last.S.time) * TICK);
      if (ticks <= 0) { // same moment (or a duplicate): the newer content wins
        last.S = S;
        last.events.push(...events);
        return;
      }
      at = last.at + ticks / TICK;
    }
    this.frames.push({ S, at, events: [...events] });
    const offset = at - now;
    if (this.offset === null || Math.abs(offset - this.offset) > LOST) this.offset = offset;
    else this.offset += (offset - this.offset) * (offset > this.offset ? 0.25 : 0.02);
    while (this.frames.length > MAX_FRAMES) this.miss(this.frames.shift().events);
  }

  // Everything before the newest snapshot is history nobody saw (the page was hidden): show the present.
  skipToLatest() {
    while (this.frames.length > 1) this.miss(this.frames.shift().events);
    const last = this.frames[0];
    if (!last) return;
    this.miss(last.events);
    last.events = [];
    this.skipped = true;
    this.play = last.at;
    this.offset = null;
  }

  // A phone may stay locked for hours: keep the newest, and always the news of an unlock or the ending.
  miss(events) {
    this.missed.push(...events);
    if (this.missed.length <= 2 * MAX_MISSED) return;
    const old = this.missed.length - MAX_MISSED;
    this.missed = this.missed.filter((event, i) => i >= old || event.e === 'unlock' || event.e === 'done');
  }

  takeMissed() {
    if (!this.missed.length) return this.missed;
    const events = this.missed;
    this.missed = [];
    return events;
  }

  // Moves playback to `now`. Returns {V, events, skipped}: the view to show, the events that happened
  // up to it, and whether history was skipped to get here.
  view(now = performance.now()) {
    now /= 1000;
    const { frames } = this;
    if (!frames.length) return null;
    const newest = frames.at(-1).at;
    const dt = this.lastView === null ? 0 : now - this.lastView;
    this.lastView = now;
    this.skipped = false;
    if (dt > PAUSED) this.skipToLatest();
    if (this.play === null) this.play = frames[0].at;
    else if (this.offset !== null) {
      const behind = now + this.offset - this.delay - this.play;
      if (behind > 2 * LOST) this.skipToLatest();
      else this.play += dt * (1 + Math.max(-0.2, Math.min(0.3, behind * 2)));
    }
    this.play = Math.min(this.play, newest);

    let events = [];
    if (frames[0].events.length) events = frames[0].events.splice(0);
    while (frames.length > 1 && frames[1].at <= this.play + 1e-6) {
      frames.shift();
      events.push(...frames[0].events.splice(0));
    }
    const a = frames[0], b = frames[1];
    if (!b) return { V: { ...a.S, players: { ...a.S.players } }, events, skipped: this.skipped };
    const t = Math.max(0, Math.min(1, (this.play - a.at) / (b.at - a.at)));
    const V = { ...a.S, players: {} };
    for (const id in a.S.players) V.players[id] = between(a.S.players[id], b.S.players[id], t);
    if (a.S.movers) {
      V.movers = {};
      for (const id in a.S.movers) {
        const mover = a.S.movers[id], next = b.S.movers?.[id];
        V.movers[id] = next && Math.hypot(next.x - mover.x, next.z - mover.z) > JUMP ? mover : between(mover, next, t);
      }
    }
    if (a.S.shades) { // parasol and mark slide; `ok` belongs to the snapshot shown
      V.shades = {};
      for (const id in a.S.shades) {
        const shade = a.S.shades[id], next = b.S.shades?.[id];
        V.shades[id] = next ? { ...shade, x: shade.x + (next.x - shade.x) * t, mark: shade.mark + (next.mark - shade.mark) * t } : shade;
      }
    }
    if (a.S.feasts) {
      V.feasts = {};
      for (const id in a.S.feasts) {
        const feast = a.S.feasts[id], next = b.S.feasts?.[id];
        V.feasts[id] = next && Math.abs(next.x - feast.x) <= JUMP
          ? { ...feast, x: feast.x + (next.x - feast.x) * t } : feast;
      }
    }
    for (const key of ['helpers', 'guests']) {
      const next = new Map(b.S[key].map((entity) => [entity.id, entity]));
      V[key] = a.S[key].map((entity) => between(entity, next.get(entity.id), t));
    }
    return { V, events, skipped: this.skipped };
  }
}
