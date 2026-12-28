// How finely the garden is drawn: as finely as the phone manages smoothly. It only watches how often frames come, because pages
// cannot ask how busy the graphics chip is or how warm the phone.
// dpr: at most so many real pixels per CSS pixel; shadows: drawn anew every n-th frame.
export const LEVELS = [{ dpr: 2, shadows: 1 }, { dpr: 1.5, shadows: 2 }, { dpr: 1.25, shadows: 2 }, { dpr: 1, shadows: 3 }];
const WINDOW = 1000;        // ms that are judged together
const SLOW = 21;            // ms per frame, on average: under 48 a second
const PATIENCE = 3;         // slow windows in a row before anything changes: loading and unlocks pass
const HELPS = 0.9;          // less than a tenth quicker is no help
const HOPELESS = 5 * 60e3;  // ms of peace after nothing helped, as with a phone that saves power and draws 30 a second whatever is asked
const RETRY = 60e3;         // ms of smooth play before the next finer level is tried; four times as long after every try
const PAUSE = 250;          // ms without a frame: the page was hidden or busy, that says nothing
const FAST = 9.5;           // ms between two frames of a screen quick enough to leave out every other one

export class Quality {
  // change(level) is called with one of LEVELS whenever it changes.
  constructor(change) {
    this.change = change;
    this.level = 0;
    this.retry = LEVELS.map(() => RETRY); // how long each level waits for its next try
    this.quietUntil = -Infinity;
    this.last = null;
    this.gap = 16;            // between two calls, smoothed
    this.odd = false;
    this.pause();
  }

  // Forget what was measured so far.
  pause() {
    this.since = null;
    this.frames = 0;
    this.slow = 0;
    this.before = null;       // ms per frame before the first step down of this attempt
    this.smoothSince = null;
  }

  // To be asked in every animation frame: draw this one?
  frame(now) {
    const gap = this.last === null ? null : now - this.last;
    this.last = now;
    if (gap === null || gap > PAUSE) { this.pause(); return true; }
    this.gap += (gap - this.gap) * 0.1;
    this.odd = this.gap < FAST && !this.odd;
    if (this.odd) return false;
    this.since ??= now;
    this.frames += 1;
    if (now - this.since >= WINDOW) this.judge(now, (now - this.since) / Math.max(1, this.frames - 1));
    return true;
  }

  judge(now, each) {
    this.since = now;
    this.frames = 1;
    if (each <= SLOW) {
      this.slow = 0;
      this.before = null;
      this.smoothSince ??= now;
      if (this.level > 0 && now - this.smoothSince >= this.retry[this.level - 1]) {
        this.retry[this.level - 1] *= 4;
        this.set(this.level - 1);
      }
      return;
    }
    this.smoothSince = null;
    if (now < this.quietUntil) return;
    this.slow += 1;
    if (this.slow < (this.before === null ? PATIENCE : 2)) return; // the first window after a change is not a fair one
    this.before ??= { each, level: this.level };
    if (this.level < LEVELS.length - 1) this.set(this.level + 1);
    else {
      // Not the drawing's fault: then it may as well be fine.
      if (each > this.before.each * HELPS && this.before.level < this.level) this.set(this.before.level);
      this.quietUntil = now + HOPELESS;
      this.before = null;
    }
  }

  set(level) {
    this.level = level;
    this.slow = 0;
    this.smoothSince = null;
    this.change(LEVELS[level]);
  }
}
