import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UNLOCKS, UPGRADES } from '../shared/config.js';
import { play } from '../scripts/balance.mjs';

for (let seed = 1; seed <= 5; seed++) test(`balance: solo, co-op and unlock-only runs (seed ${seed})`, t => {
  const solo = play({ seed, limit: 32 * 60 });
  const duo = play({ seed, limit: 32 * 60, count: 2 });
  const onlyUnlocks = play({ seed, upgrades: false, limit: 50 * 60 });
  const first = solo.purchases.find(p => p.e === 'unlock').time;
  const coopGain = 1 - duo.time / solo.time;
  const upgradeGain = 1 - solo.time / onlyUnlocks.time;
  assert.equal(solo.S.done, true);
  assert.equal(duo.S.done, true);
  assert.equal(onlyUnlocks.S.done, true);
  assert.equal(onlyUnlocks.purchases.some(p => p.e === 'upgrade'), false);
  assert.ok(solo.time >= 22 * 60 && solo.time <= 32 * 60, `solo time ${solo.time}`);
  assert.ok(first <= 75, `first unlock ${first}`);
  assert.ok(solo.gap <= 150, `longest solo gap ${solo.gap}`);
  // Roughly 30%; leave a couple percentage points of room for seed variance.
  assert.ok(coopGain >= 0.28, `co-op gain ${coopGain}`);
  assert.ok(upgradeGain >= 0.1, `upgrade gain ${upgradeGain}`);
  let previous = 0, fast = 0, purchases = 0;
  for (const p of solo.purchases) if (p.time < 600) {
    if (p.time - previous <= 90) fast++;
    purchases++;
    previous = p.time;
  }
  assert.ok(fast >= purchases * 0.8, `only ${fast}/${purchases} early gaps at most 90s`);
  t.diagnostic(`solo ${solo.time.toFixed(1)}s; co-op ${duo.time.toFixed(1)}s; unlock-only ${onlyUnlocks.time.toFixed(1)}s; first unlock ${first.toFixed(1)}s; longest gaps ${solo.gap.toFixed(1)}, ${duo.gap.toFixed(1)}, ${onlyUnlocks.gap.toFixed(1)}s`);
});

test('late in the game the helpers alone earn less than half of what they and one busy player earn', t => {
  const unlocked = Object.fromEntries(Object.keys(UNLOCKS).filter(id => id !== 'statue').map(id => [id, true]));
  for (const level of [2, 9]) {
    const upgrades = Object.fromEntries(Object.entries(UPGRADES).map(([id, u]) => [id, Math.min(level, u.costs.length)]));
    const earned = count => [1, 2, 3, 4].reduce((sum, seed) => {
      const run = limit => play({ saved: { unlocked, upgrades }, count, seed, upgrades: false, padsToo: false, limit }).S.earned;
      return sum + run(900) - run(60);
    }, 0);
    const alone = earned(0), solo = earned(1), share = alone / solo;
    assert.ok(share > 0.1 && share <= 0.45, `level ${level}: the helpers earn ${share} of ${solo}`);
    t.diagnostic(`upgrades at ${level}: ${(share * 100).toFixed(0)} % of ${solo} coins in 4 x 14 minutes`);
  }
});
