// How finely the garden is drawn: as finely as the phone manages smoothly. It only watches how often frames come, because pages
// cannot ask how busy the graphics chip is or how warm the phone.
// dpr: at most so many real pixels per CSS pixel; shadows: drawn anew every n-th frame.
export const LEVELS = [{ dpr: 2, shadows: 1 }, { dpr: 1.5, shadows: 2 }, { dpr: 1.25, shadows: 2 }, { dpr: 1, shadows: 3 }];
const WINDOW = 1000;        // ms that are judged together
const SLOW = 21;            // ms per frame, on average: under 48 a second
const PATIENCE = 3;         // slow windows in a row before anything changes: loading and unlocks pass
const HELPS = 0.9;          // less than a tenth quicker is no help
const HOPELESS = 5 * 60e3;  // ms of peace after nothing helped, as with a phone that saves power and draws 30 a second whatever is asked; four times as long after every such try
const RETRY = 60e3;         // ms of smooth play before the next finer level is tried; four times as long after every try
const PAUSE = 250;          // ms without a frame: the page was hidden or busy, that says nothing
const FAST = 9.5;           // ms between two frames of a screen quick enough to leave out every other one

export class Quality {
  // change(level) is called with one of LEVELS whenever it changes.
  constructor(change) {
    this.change = change;
    this.level = 0;
    this.retry = LEVELS.map(() => RETRY); // how long each level waits for its next try
    this.quiet = HOPELESS;
    this.quietUntil = -Infinity;
    this.before = null;       // {each, level}: ms per frame and level before the first step down of this attempt
    this.smooth = 0;          // ms of smooth play since it was last slow
    this.last = null;
    this.gap = 16;            // between two calls, smoothed
    this.odd = false;
    this.pause();
  }

  // Forget the window under way. What an attempt began with stays: the phone may be locked in the middle of it.
  pause() {
    this.since = null;
    this.frames = 0;
    this.slow = 0;
  }
  // The next frame has to be drawn: a new size empties the picture.
  redraw() { this.odd = true; }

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
      this.smooth += WINDOW;
      if (this.level > 0 && this.smooth >= this.retry[this.level - 1]) {
        this.retry[this.level - 1] *= 4;
        this.set(this.level - 1);
      }
      return;
    }
    this.smooth = 0;
    if (now < this.quietUntil) return;
    this.slow += 1;
    if (this.slow < (this.before === null ? PATIENCE : 2)) return; // the first window after a change is not a fair one
    this.before ??= { each, level: this.level };
    if (this.level < LEVELS.length - 1) this.set(this.level + 1);
    else {
      // Not the drawing's fault: then it may as well be fine.
      if (each > this.before.each * HELPS && this.before.level < this.level) this.set(this.before.level);
      this.quietUntil = now + this.quiet;
      this.quiet *= 4;
      this.before = null;
    }
  }

  set(level) {
    this.level = level;
    this.slow = 0;
    this.smooth = 0;
    this.change(LEVELS[level]);
  }
}
