// What the parasols and the second chairs of the beach are worth to practice players; a file of its own, as it takes a while.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLACES } from '../shared/config.js';
import { play } from '../scripts/balance.mjs';

const place = 'summer', { unlocks, upgrades } = PLACES[place];
const open = (...ids) => Object.fromEntries(ids.map((id) => [id, true]));
const levels = (level) => Object.fromEntries(Object.entries(upgrades).map(([id, u]) => [id, Math.min(level, u.costs.length)]));

test('looking after the shade pays, and so do the second chairs, for one person alone and for two', (t) => {
  // One game differs much from the next by chance: the average of ten of 14 minutes each.
  const income = (id, count, shade) => {
    let sum = 0;
    const ids = Object.keys(unlocks), saved = { unlocked: open(...ids.slice(0, ids.indexOf(id) + 1)), upgrades: levels(3) };
    for (let seed = 1; seed <= 10; seed++) { const run = (limit) => play({ place, saved, count, seed, upgrades: false, padsToo: false, shade, limit }).S.earned; sum += run(900) - run(60); }
    return sum / 140;
  };
  const more = (a, b) => `${b.toFixed(0)} instead of ${a.toFixed(0)} a minute (${((b / a - 1) * 100).toFixed(0)} % more)`;
  const never = income('caramelo', 1, 'never'), pushed = income('caramelo', 1, 'push');
  t.diagnostic(`pushing the parasol: ${more(never, pushed)}`); assert.ok(pushed >= 1.05 * never);
  for (const [count, least] of [[1, 1.08], [2, 1.1]]) {
    const first = income('truck', count, 'push'), both = income('chairsB', count, 'push');
    t.diagnostic(`second chairs, ${count} playing: ${more(first, both)}`); assert.ok(both >= least * first);
  }
});
