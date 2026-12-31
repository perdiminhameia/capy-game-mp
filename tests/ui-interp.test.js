import { test } from 'node:test';
import assert from 'node:assert/strict';
import { angle, Interpolator } from '../client/interp.js';
import { early } from './fixtures.js';

const STEP = 1 / 12;
const at = (k, x = k, extra = {}) => { const S = early(); S.time = Math.round((5 + k * STEP) * 100) / 100; S.players.p1.x = x; return Object.assign(S, extra); };

test('headings turn the short way round', () => {
  assert.ok(Math.abs(angle(Math.PI - 0.1, -Math.PI + 0.1, 0.5) - Math.PI) < 1e-8);
});

// Plays `n` snapshots of someone walking 1 m per snapshot, delivered at `arrival(k)` ms; returns the largest step per 10 ms.
function smoothness(arrival, n = 60) {
  const i = new Interpolator(), xs = [];
  let k = 0;
  for (let now = 0; now < (n - 3) * 1000 * STEP; now += 10) {
    while (k < n && arrival(k) <= now) i.push(at(k++), [], now);
    const shown = i.view(now);
    if (shown) xs.push(shown.V.players.p1.x);
  }
  const steps = xs.slice(40).map((x, j) => x - xs[j + 39]);
  return { max: Math.max(...steps), min: Math.min(...steps), end: xs.at(-1) };
}

test('even motion under jitter and after a delivery gap, without falling behind', () => {
  const normal = 0.01 / STEP;
  const jitter = smoothness((k) => k * 1000 * STEP + (k * 7919 % 60));
  assert.ok(jitter.max < normal * 1.45 && jitter.min > normal * 0.6, JSON.stringify(jitter));
  // snapshots 20-23 are held back 300 ms and then arrive at once
  const gap = smoothness((k) => (k >= 20 && k < 24 ? 24 * 1000 * STEP + k - 20 : k * 1000 * STEP));
  assert.ok(gap.max < normal * 1.45 && gap.min >= 0, JSON.stringify(gap));
  assert.ok(gap.end > 60 - 3 - 4.5, JSON.stringify(gap));
});

test('state and events of a snapshot appear together, once', () => {
  const i = new Interpolator();
  const more = at(1); more.sources.tree1 = { n: 2, p: 0 };
  i.push(at(0), [], 0);
  i.view(0);
  i.push(more, [{ e: 'pick' }], 83);
  let seen = 0;
  for (let now = 90; now < 600; now += 16) {
    const { V, events } = i.view(now);
    seen += events.length;
    assert.equal(V.sources.tree1.n, seen ? 2 : 3);
  }
  assert.equal(seen, 1);
});

test('moving stations follow the same clock as the rest of the view', () => {
  const i = new Interpolator(0), a = at(0), b = at(1);
  a.movers = { vendor: { x: 0, z: 2, ry: Math.PI - 0.1, moving: true } };
  b.movers = { vendor: { x: 4, z: 4, ry: -Math.PI + 0.1, moving: false } };
  i.push(a, [], 0); i.push(b, [], 83);
  i.view(0);
  const { V } = i.view(42);
  assert.ok(V.movers.vendor.x > 0 && V.movers.vendor.x < 4);
  assert.ok(V.movers.vendor.z > 2 && V.movers.vendor.z < 4);
  assert.ok(Math.abs(V.movers.vendor.ry - Math.PI) < 0.1);
  assert.equal(V.movers.vendor.moving, true);
  assert.equal(a.movers.vendor.x, 0);
});

test('a page that was hidden shows the present; the unseen events are only reported', () => {
  const i = new Interpolator();
  i.push(at(0), [], 0);
  i.view(0);
  for (let k = 1; k <= 100; k++) i.push(at(k), [{ e: 'made', k }], k * 1000 * STEP);
  const shown = i.view(100 * 1000 * STEP + 20);
  assert.equal(shown.V.players.p1.x, 100);
  assert.deepEqual(shown.events, []);
  assert.equal(i.takeMissed().length, 100);
  assert.equal(i.takeMissed().length, 0);
  assert.equal(shown.skipped, true);
  assert.equal(i.view(100 * 1000 * STEP + 40).skipped, false);
});

test('hours behind a locked screen keep the news but not every event', () => {
  const i = new Interpolator();
  i.push(at(0), [], 0);
  i.view(0);
  for (let k = 1; k <= 5000; k++) i.push(at(k), [{ e: k === 10 ? 'unlock' : 'made' }], k * 1000 * STEP);
  i.view(5000 * 1000 * STEP);
  const missed = i.takeMissed();
  assert.ok(missed.length <= 450, String(missed.length));
  assert.equal(missed.filter((e) => e.e === 'unlock').length, 1);
});

test('the truck drives in and backs out smoothly, and stands there from its own snapshot on', () => {
  const i = new Interpolator(), truck = (x, here) => ({ movers: { truck: { x, z: 14.4, ry: -Math.PI / 2, moving: !here, here } } });
  [truck(7, false), truck(6.2, true), truck(6.2, false), truck(7, false)].forEach((s, k) => i.push(at(k, k, s), [], k * 1000 * STEP));
  i.view(0);
  const shown = [];
  for (let now = 5; now < 600; now += 5) shown.push(i.view(now).V.movers.truck);
  assert.ok(shown.some((t) => t.x > 6.3 && t.x < 6.9 && !t.here && t.moving), 'between two snapshots, still on its way');
  assert.ok(shown.some((t) => t.here && t.x === 6.2), 'there when it has arrived');
  assert.ok(shown.filter((t) => t.here).every((t) => t.x === 6.2));
  assert.equal(shown.at(-1).x, 7, 'gone again');
});

test('a mover more than 5 m from where it was is shown there until then, never slid across', () => {
  const i = new Interpolator(), mover = (x) => ({ movers: { truck: { x, z: 14.4, ry: 0, moving: true, here: false } } });
  [mover(-17), mover(17), mover(11.9), mover(7)].forEach((s, k) => i.push(at(k, k, s), [], k * 1000 * STEP));
  i.view(0);
  const seen = new Set();
  for (let now = 5; now < 600; now += 5) seen.add(i.view(now).V.movers.truck.x);
  assert.deepEqual([...seen].filter((x) => x > -17 && x < 7), [], 'nothing between -17 and 17');
  assert.deepEqual([...seen].filter((x) => x > 11.9 && x < 17), [], '17 to 11.9 is 5.1 m');
  assert.ok([...seen].some((x) => x > 7 && x < 11.9), 'a drive of 4.9 m is one');
});

test('the feast cart slides only short moves; its other state and events stay together', () => {
  const i = new Interpolator(0);
  const feast = (x, st) => ({ feasts: { festa: { x, st, p: 0.3, need: { massa: 2 }, has: {} } } });
  const a = at(0, 0, feast(0, 'order')), b = at(1, 0, feast(4, 'toOven'));
  i.push(a, [], 0); i.push(b, [{ e: 'bell' }], 83);
  i.view(0);
  const halfway = i.view(42);
  assert.ok(halfway.V.feasts.festa.x > 0 && halfway.V.feasts.festa.x < 4);
  assert.equal(halfway.V.feasts.festa.st, 'order');
  assert.deepEqual(halfway.events, []);
  assert.equal(a.feasts.festa.x, 0);
  assert.equal(i.view(90).V.feasts.festa.st, 'toOven');
  const jump = new Interpolator(0);
  jump.push(at(0, 0, feast(0, 'order')), [], 0);
  jump.push(at(1, 0, feast(5.1, 'toTable')), [], 83);
  jump.view(0); assert.equal(jump.view(42).V.feasts.festa.x, 0);
  const missing = new Interpolator(0);
  missing.push(at(0, 0, feast(2, 'order')), [], 0); missing.push(at(1), [], 83);
  missing.view(0); assert.equal(missing.view(42).V.feasts.festa.x, 2);
});

test('the parasol and its mark slide; whether it shades belongs to the snapshot shown', () => {
  const i = new Interpolator(), shade = (x, mark, ok) => ({ shades: { chairsA: { x, mark, ok } } });
  i.push(at(0, 0, shade(0, 1, false)), [], 0);
  i.push(at(1, 1, shade(1, 2, true)), [], 1000 * STEP);
  i.view(0);
  let seen;
  for (let now = 5; now < 250 && !seen; now += 5) {
    const s = i.view(now).V.shades.chairsA;
    if (s.x > 0.2 && s.x < 0.8) seen = s;
  }
  assert.ok(seen, 'somewhere on the way');
  assert.ok(Math.abs(seen.mark - seen.x - 1) < 1e-9);
  assert.equal(seen.ok, false);
});
