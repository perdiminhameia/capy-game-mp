// The beach as practice players find it (scripts/balance.mjs --place summer).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLACES } from '../shared/config.js';
import { play } from '../scripts/balance.mjs';

const place = 'summer', { unlocks, upgrades } = PLACES[place];
const open = (...ids) => Object.fromEntries(ids.map((id) => [id, true]));
const levels = (level) => Object.fromEntries(Object.entries(upgrades).map(([id, u]) => [id, Math.min(level, u.costs.length)]));
// What `count` players earn in 4 x 14 minutes once everything runs, without opening or buying anything more.
const earned = (unlocked, level, count) => [1, 2, 3, 4].reduce((sum, seed) => {
  const run = (limit) => play({ place, saved: { unlocked, upgrades: levels(level) }, count, seed, upgrades: false, padsToo: false, limit }).S.earned;
  return sum + run(900) - run(60);
}, 0);

const seconds = (n) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
const games = [], SEEDS = 6;
for (let seed = 1; seed <= SEEDS; seed++) test(`the beach: solo, co-op and unlock-only runs (seed ${seed})`, (t) => {
  const solo = play({ place, seed, limit: 3600 }), duo = play({ place, seed, count: 2, limit: 3600 }), plain = play({ place, seed, upgrades: false, limit: 5400 });
  for (const run of [solo, duo, plain]) assert.equal(run.S.done, true);
  const first = solo.purchases.find((p) => p.e === 'unlock').time, pays = 1 - solo.time / plain.time;
  assert.ok(first <= 75, `first unlock ${first}`);
  assert.ok(solo.time >= 33 * 60 && solo.time <= 42 * 60, `solo time ${solo.time}`);
  assert.ok(solo.gap <= 150, `longest gap ${solo.gap}`);
  assert.ok(duo.time <= 0.8 * solo.time, `co-op ${duo.time} of ${solo.time}`);
  assert.ok(pays >= 0.1, `upgrades gain ${pays}`);
  assert.ok(solo.tosses + duo.tosses <= 3, `hands seldom fill with what nobody wants: ${solo.tosses}, ${duo.tosses}`);
  games.push({ solo: solo.time, duo: duo.time, purchases: solo.purchases });
  t.diagnostic(`solo ${seconds(solo.time)}; co-op ${seconds(duo.time)}; unlock-only ${seconds(plain.time)}; first ${first.toFixed(0)} s; gaps ${solo.gap.toFixed(0)}, ${duo.gap.toFixed(0)}, ${plain.gap.toFixed(0)} s`);
});

test('the whole beach takes one player 35 to 40 minutes, two at least a quarter less, and something new comes about every two minutes', (t) => {
  assert.equal(games.length, SEEDS);
  const mean = (list) => list.reduce((a, b) => a + b) / list.length, solo = mean(games.map((g) => g.solo)), gain = mean(games.map((g) => 1 - g.duo / g.solo));
  assert.ok(solo >= 35 * 60 && solo <= 40 * 60, `${solo}`);
  assert.ok(gain >= 0.25, `${gain}`);
  const between = games.flatMap(({ purchases }) => purchases.map((p, i) => p.time - (purchases[i - 1]?.time ?? 0)));
  assert.ok(between.filter((n) => n <= 120).length >= 0.85 * between.length, `${between.filter((n) => n > 120).length} of ${between.length} waits over two minutes`);
  t.diagnostic(`on average ${seconds(solo)}, two ${(gain * 100).toFixed(0)} % sooner; ${between.filter((n) => n > 120).length} of ${between.length} waits over two minutes`);
});

test('at the beach too the helpers alone earn less than half of what they and one busy player earn', (t) => {
  // Guests want more and more that only players make: alone the helpers soon have nothing left to do.
  for (const level of [2, 9]) {
    const all = open(...Object.keys(unlocks)), alone = earned(all, level, 0), solo = earned(all, level, 1), share = alone / solo;
    assert.ok(alone > 0 && share <= 0.45, `level ${level}: the helpers earn ${share} of ${solo}`);
    t.diagnostic(`upgrades at ${level}: ${(share * 100).toFixed(1)} % of ${solo} coins`);
  }
});

test('every new dish is worth the walk: one player earns clearly more with it', (t) => {
  const ids = Object.keys(unlocks).filter((id) => id !== 'chairsA'); // the chairs are measured by themselves
  for (const [id, level, more] of [['vendor', 1, 1.2], ['acai', 2, 1.12], ['truck', 3, 1.12], ['net', 3, 1.12]]) {
    const before = id === 'truck' || id === 'net' ? Object.keys(unlocks).slice(0, Object.keys(unlocks).indexOf(id)) : ids.slice(0, ids.indexOf(id));
    const without = earned(open(...before), level, 1), withIt = earned(open(...before, id), level, 1);
    assert.ok(withIt >= more * without, `${id}: ${withIt} with it, ${without} without`);
    t.diagnostic(`${id}: ${without} coins without, ${withIt} with it (${((withIt / without - 1) * 100).toFixed(0)} % more)`);
  }
});

test('shade nobody looks after costs a tenth to a fifth of what the chairs bring; the jaguar gets most of it back', (t) => {
  // What guests in the chairs leave for each coin on the menu, with as much to do for the player.
  const perCoin = (unlocked, shade) => {
    let paid = 0, tip = 0;
    for (let seed = 1; seed <= 6; seed++) { const run = play({ place, saved: { unlocked, upgrades: levels(3) }, seed, upgrades: false, padsToo: false, shade, limit: 1200 }); for (const id of ['chairsA', 'chairsB']) { paid += run.income[id] ?? 0; tip += run.tips[id] ?? 0; } }
    return paid / (paid - tip);
  };
  const ids = Object.keys(unlocks), some = open(...ids.slice(0, ids.indexOf('chairsB') + 1)), jaguar = { ...some, onca: true };
  const best = perCoin(some, 'always'), never = perCoin(some, 'never'), helped = perCoin(jaguar, 'push'), loss = 1 - never / best;
  t.diagnostic(`${best.toFixed(2)} in the shade, ${never.toFixed(2)} neglected (${(loss * 100).toFixed(0)} % less), ${helped.toFixed(2)} with the jaguar`);
  assert.ok(loss >= 0.1 && loss <= 0.2, `${loss}`);
  assert.ok(helped > never + 0.5 * (best - never), `${helped}`);
});
