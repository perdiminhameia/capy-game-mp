// The beach as practice players find it (scripts/balance.mjs --place summer).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLACES } from '../shared/config.js';
import { play } from '../scripts/balance.mjs';

const place = 'summer', { unlocks, upgrades } = PLACES[place];
const open = (...ids) => Object.fromEntries(ids.map((id) => [id, true]));
const levels = (level) => Object.fromEntries(Object.entries(upgrades).map(([id, u]) => [id, Math.min(level, u.costs.length)]));
const complete = ({ S }) => Object.keys(unlocks).every((id) => S.unlocked[id]);
// What `count` players earn in 4 x 14 minutes once everything runs, without opening or buying anything more.
const earned = (unlocked, level, count) => [1, 2, 3, 4].reduce((sum, seed) => {
  const run = (limit) => play({ place, saved: { unlocked, upgrades: levels(level) }, count, seed, upgrades: false, padsToo: false, limit }).S.earned;
  return sum + run(900) - run(60);
}, 0);

const gains = [];
for (let seed = 1; seed <= 5; seed++) test(`the beach: solo, co-op and unlock-only runs (seed ${seed})`, (t) => {
  const solo = play({ place, seed, limit: 1200 }), duo = play({ place, seed, count: 2, limit: 1200 }), plain = play({ place, seed, upgrades: false, limit: 1800 });
  for (const run of [solo, duo, plain]) assert.ok(complete(run));
  const first = solo.purchases.find((p) => p.e === 'unlock').time, gain = 1 - duo.time / solo.time, pays = 1 - solo.time / plain.time;
  assert.ok(first <= 75, `first unlock ${first}`);
  assert.ok(solo.time >= 12 * 60 && solo.time <= 15 * 60, `solo time ${solo.time}`);
  assert.ok(solo.gap <= 150, `longest gap ${solo.gap}`);
  gains.push(gain);
  assert.ok(gain >= 0.2, `co-op gain ${gain}`);
  assert.ok(pays >= 0.05, `upgrades gain ${pays}`);
  assert.ok(solo.tosses + duo.tosses <= 1, 'hands seldom fill with what nobody wants');
  t.diagnostic(`solo ${solo.time.toFixed(0)} s; co-op ${duo.time.toFixed(0)} s; unlock-only ${plain.time.toFixed(0)} s; first ${first.toFixed(0)} s; gaps ${solo.gap.toFixed(0)}, ${duo.gap.toFixed(0)}, ${plain.gap.toFixed(0)} s`);
});

test('two are clearly sooner: single games differ by chance, the average counts', () => {
  assert.equal(gains.length, 5);
  assert.ok(gains.reduce((a, b) => a + b) / 5 >= 0.27, `co-op gains ${gains}`);
});

test('at the beach too the helpers alone earn less than half of what they and one busy player earn', (t) => {
  for (const level of [2, 9]) {
    const all = open(...Object.keys(unlocks)), alone = earned(all, level, 0), solo = earned(all, level, 1), share = alone / solo;
    assert.ok(share > 0.1 && share <= 0.45, `level ${level}: the helpers earn ${share} of ${solo}`);
    t.diagnostic(`upgrades at ${level}: ${(share * 100).toFixed(0)} % of ${solo} coins`);
  }
});

test('the vendor is worth walking to', (t) => {
  const without = earned(open('palm2', 'tideB'), 1, 1), withHim = earned(open('palm2', 'tideB', 'vendor'), 1, 1);
  assert.ok(withHim >= 1.2 * without, `${withHim} with him, ${without} without`);
  t.diagnostic(`${withHim} coins with him, ${without} without`);
});
