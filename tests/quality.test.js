import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, Quality } from '../client/quality.js';

// A phone whose screen shows `hz` pictures a second and needs cost(level, seconds) ms to draw one. Returns what it chose and how smooth it was.
function play(cost, seconds, { hz = 60, hidden = [] } = {}) {
  const tick = 1000 / hz, changes = [], drawn = [];
  const q = new Quality((level) => changes.push([Math.round(now / 1000), LEVELS.indexOf(level)]));
  let now = 0;
  while (now < seconds * 1000) {
    const draws = q.frame(now);
    if (draws) drawn.push(now);
    now += draws ? Math.max(1, Math.ceil(cost(q.level, now / 1000) / tick - 1e-6)) * tick : tick;
    for (const [at, ms] of hidden) if (now >= at * 1000 && now < at * 1000 + tick) now += ms;
  }
  const fps = (from, to) => drawn.filter((t) => t >= from * 1000 && t < to * 1000).length / (to - from);
  return { changes, fps, level: q.level };
}

test('a phone that manages keeps the finest picture', () => {
  assert.deepEqual(play(() => 9, 300).changes, []);
});
test('quick screens draw at most every other picture, others all', () => {
  for (const [hz, fps] of [[60, 60], [90, 90], [120, 60], [144, 72]]) assert.ok(Math.abs(play(() => 3, 20, { hz }).fps(5, 20) - fps) < 1.5, String(hz));
});
test('a weak phone gets a coarser picture within seconds, only as coarse as needed, and stays smooth', () => {
  const weak = play((level) => [30, 20, 14, 10][level], 600);
  assert.ok(weak.changes[0][0] <= 5 && weak.fps(12, 70) > 58, JSON.stringify(weak.changes));
  assert.equal(weak.level, 2);
  assert.ok(weak.changes.length <= 6, `it does not go back and forth: ${JSON.stringify(weak.changes)}`);
});
test('a phone that gets warm later is helped then, and may be fine again after cooling down', () => {
  const warm = play((level, s) => (s > 100 && s < 200 ? [25, 15, 12, 10] : [12, 9, 8, 7])[level], 700);
  assert.ok(warm.changes[0][0] > 100 && warm.changes[0][0] < 106); assert.equal(warm.level, 0);
});
test('where coarser does not help, as when saving power, the fine picture comes back and is left alone', () => {
  const saving = play(() => 32, 280);
  assert.equal(saving.level, 0);
  assert.ok(saving.changes.at(-1)[0] < 15, JSON.stringify(saving.changes));
});
test('a phone too weak even for the coarsest keeps what helped', () => {
  assert.equal(play((level) => [90, 60, 45, 30][level], 100).level, 3);
});
test('a hidden page and a short hiccup change nothing', () => {
  assert.deepEqual(play((_, s) => (s > 20 && s < 22 ? 30 : 9), 60, { hidden: [[5, 4000], [9, 700], [30, 60000]] }).changes, []);
});
