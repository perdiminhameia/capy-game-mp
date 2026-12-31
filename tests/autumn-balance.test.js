// The whole farm as practice players find it (scripts/balance.mjs --place autumn); its first quarter of an hour stands in tests/autumn-sim.test.js, what the giant pizza is worth in tests/autumn-feast.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLACES } from '../shared/config.js';
import { play } from '../scripts/balance.mjs';

const place = 'autumn', { unlocks, upgrades } = PLACES[place];
const open = (...ids) => Object.fromEntries(ids.map((id) => [id, true]));
const levels = (level) => Object.fromEntries(Object.entries(upgrades).map(([id, u]) => [id, Math.min(level, u.costs.length)]));
// What `count` players earn in 4 x 14 minutes once everything runs, without opening or buying anything more.
const earned = (unlocked, level, count) => [1, 2, 3, 4].reduce((sum, seed) => {
  const run = (limit) => play({ place, saved: { unlocked, upgrades: levels(level) }, count, seed, upgrades: false, padsToo: false, limit }).S.earned;
  return sum + run(900) - run(60);
}, 0);

const seconds = (n) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
const games = [], SEEDS = 6;
for (let seed = 1; seed <= SEEDS; seed++) test(`the farm: solo, co-op and unlock-only runs (seed ${seed})`, (t) => {
  const solo = play({ place, seed, limit: 4500 }), duo = play({ place, seed, count: 2, limit: 4500 }), plain = play({ place, seed, upgrades: false, limit: 9000 });
  for (const run of [solo, duo, plain]) assert.equal(run.S.done, true);
  const first = solo.purchases.find((p) => p.e === 'unlock').time, pays = 1 - solo.time / plain.time;
  assert.ok(first <= 75, `first unlock ${first}`);
  assert.ok(solo.time >= 42 * 60 && solo.time <= 51 * 60, `solo time ${solo.time}`);
  // Everything else comes as quickly as ever; only the savings box, left to the end here, is a longer wait.
  const [last, before] = solo.purchases.toReversed(), wait = last.time - before.time;
  assert.equal(last.id, 'forno'); assert.ok(wait <= 440, `the wait for the oven ${wait}`);
  const gap = Math.max(...solo.purchases.slice(0, -1).map((p, i) => p.time - (solo.purchases[i - 1]?.time ?? 0)));
  assert.ok(gap <= 175, `longest gap ${gap}`);
  assert.ok(duo.time <= 0.8 * solo.time, `co-op ${duo.time} of ${solo.time}`);
  assert.ok(pays >= 0.1, `upgrades gain ${pays}`);
  assert.ok(solo.tosses + duo.tosses <= 3, `hands seldom fill with what nobody wants: ${solo.tosses}, ${duo.tosses}`);
  games.push({ wait, solo: solo.time, duo: duo.time, purchases: solo.purchases });
  t.diagnostic(`solo ${seconds(solo.time)}; co-op ${seconds(duo.time)}; unlock-only ${seconds(plain.time)}; first ${first.toFixed(0)} s; gap ${gap.toFixed(0)} s; for the oven ${wait.toFixed(0)}, ${duo.gap.toFixed(0)}, ${plain.gap.toFixed(0)} s`);
});

test('the whole farm takes one player about 46 minutes with everything paid at the end, two at least a quarter less, and something new comes about every two minutes', (t) => {
  assert.equal(games.length, SEEDS);
  const mean = (list) => list.reduce((a, b) => a + b) / list.length, solo = mean(games.map((g) => g.solo)), gain = mean(games.map((g) => 1 - g.duo / g.solo));
  assert.ok(solo >= 44 * 60 && solo <= 49 * 60, `${solo}`);
  assert.ok(mean(games.map((g) => g.wait)) <= 400, 'the last wait');
  assert.ok(gain >= 0.25, `${gain}`);
  const between = games.flatMap(({ purchases }) => purchases.map((p, i) => p.time - (purchases[i - 1]?.time ?? 0)));
  assert.ok(between.filter((n) => n <= 120).length >= 0.75 * between.length, `${between.filter((n) => n > 120).length} of ${between.length} waits over two minutes`);
  t.diagnostic(`on average ${seconds(solo)}, two ${(gain * 100).toFixed(0)} % sooner; ${between.filter((n) => n > 120).length} of ${between.length} waits over two minutes`);
});

test('whoever puts everything into the capybara oven as early as it takes it still gets through, only later', (t) => {
  for (const count of [1, 2]) {
    const run = play({ place, count, seed: 2, saves: true, limit: 4500 });
    assert.equal(run.S.done, true); assert.ok(run.time <= (count === 1 ? 54 : 36) * 60, `${run.time}`); assert.ok(run.gap <= 320, `${run.gap}`);
    assert.equal(run.purchases.at(-1).id, 'forno'); t.diagnostic(`${count} playing: ${seconds(run.time)}, longest wait ${seconds(run.gap)}`);
  }
});

test('on the farm too the helpers alone earn less than half of what they and one busy player earn', (t) => {
  // Guests want more and more that only players make: alone the helpers soon have nothing left to do.
  for (const level of [2, 9]) {
    const all = open(...Object.keys(unlocks)), alone = earned(all, level, 0), solo = earned(all, level, 1), share = alone / solo;
    assert.ok(alone > 0 && share <= 0.45, `level ${level}: the helpers earn ${share} of ${solo}`);
    t.diagnostic(`upgrades at ${level}: ${(share * 100).toFixed(1)} % of ${solo} coins`);
  }
});

test('every new dish is worth the walk: one player earns clearly more with it', (t) => {
  const ids = Object.keys(unlocks);
  for (const [id, level, more] of [['festa', 3, 1.12], ['banana', 3, 1.12], ['calabresa', 3, 1.12]]) {
    const before = ids.slice(0, ids.indexOf(id));
    const without = earned(open(...before), level, 1), withIt = earned(open(...before, id), level, 1);
    assert.ok(withIt >= more * without, `${id}: ${withIt} with it, ${without} without`);
    t.diagnostic(`${id}: ${without} coins without, ${withIt} with it (${((withIt / without - 1) * 100).toFixed(0)} % more)`);
  }
});
