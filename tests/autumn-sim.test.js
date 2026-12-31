import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS, PACE, PLACES, TIP_BASE, TIP_MOOD_EXPONENT, TRIP_SECONDS, benchNeeds, handsStuck, partLimit, playerCapacity, placeOf } from '../shared/config.js';
import { addPlayer, awayCoins, createState, dropCarry, startTrip, step, view } from '../shared/sim.js';
import { play } from '../scripts/balance.mjs';

const place = 'autumn', { ending, recipes, upgrades, unlocks } = PLACES[place];
const all = Object.keys(unlocks), taste = all.slice(0, all.indexOf('cutia') + 1);
const open = ids => Object.fromEntries(ids.map(id => [id, true]));
const before = id => taste.slice(0, taste.indexOf(id));
const through = id => [...before(id), id];
const mu = 'pizzaMucarela', ma = 'pizzaMarguerita', rawMu = recipes[mu].raw, rawMa = recipes[ma].raw;
const dt = 1 / 24;

function farm({ ids = taste, arrivals = false, players = 1, progress = {} } = {}) {
  const S = createState({ place, open: [place], places: { [place]: { unlocked: open(ids), ...progress } } });
  for (let i = 1; i <= players; i++) addPlayer(S, { id: `p${i}` });
  if (!arrivals) S._arrival = Infinity;
  step(S, 0);
  return S;
}

function at(S, id, p = S.players.p1) {
  const s = placeOf(S).stations[id];
  Object.assign(p, { x: s.x + s.solid.w / 2 + 0.6, z: s.z, moving: false, _calmAt: 0 });
}

function order(S, item, pool = 'tableA') {
  const id = `table-${pool}`;
  const g = { id, group: id, pool, seat: 0, x: 0, z: 0, st: 'wait', want: { item, qty: 1, got: 0 }, mood: 0 };
  S.guests.push(g);
  return g;
}

for (const [level, cap, limit] of [[0, 4, 1], [1, 6, 1], [2, 8, 2], [4, 12, 3]]) test(`part sources cap each ingredient at ${limit} in ${cap} hands`, () => {
  const S = farm({ progress: { upgrades: { basket: level } } }), p = S.players.p1;
  assert.equal(playerCapacity(S), cap);
  assert.equal(partLimit(S), limit);
  for (const [id, item] of [['dough', 'massa'], ['dairy', 'mussarela']]) {
    at(S, id);
    const picks = step(S, 2).filter(e => e.e === 'pick');
    assert.equal(picks.length, limit);
    assert.ok(picks.every(e => e.src === id && e.item === item));
  }
  at(S, 'vine1'); step(S, 3);
  assert.equal(p.carry.filter(i => i === 'uva').length, cap - 2 * limit, 'other sources still fill any remaining space');
});

test('bench targets the first waiting table, not a later order', () => {
  const S = farm();
  order(S, ma, 'tableB'); order(S, mu);
  step(S, dt);
  assert.equal(S.benches.benchA.for, ma, 'guest list order, not station order');
  assert.deepEqual(benchNeeds(S, 'benchA'), recipes[ma].parts);
});

test('a raw pizza in the oven covers one order, but not two orders for that pizza', () => {
  const S = farm(), b = S.benches.benchA;
  S.ovens.oven.in.push(rawMu);
  order(S, mu); step(S, dt);
  assert.equal(b.for, null);
  order(S, mu, 'tableB'); step(S, dt);
  assert.equal(b.for, mu);
});

test('finished pizzas in an oven and both raw and finished pizzas in hands cover orders', () => {
  const S = farm({ players: 2 }), b = S.benches.benchA;
  const a = order(S, ma); order(S, mu, 'tableB');
  S.ovens.oven.out.push(ma);
  S.players.p2.carry.push(rawMu);
  step(S, dt); assert.equal(b.for, null);
  S.players.p2.carry[0] = mu;
  step(S, dt); assert.equal(b.for, null);
  S.players.p2.carry.length = 0;
  S.helpers[0].carry.push(rawMu);
  step(S, dt); assert.equal(b.for, null);
  S.helpers[0].carry.length = 0;
  step(S, dt); assert.equal(b.for, mu);
  assert.equal(a.want.item, ma);
});

test('a covered older order is skipped, including work on other benches', () => {
  const S = farm();
  order(S, mu); order(S, ma, 'tableB');
  S.benches.other = { for: mu, has: ['massa'], out: null };
  step(S, dt);
  assert.equal(S.benches.benchA.for, ma);
  S.benches.benchA.for = null;
  S.benches.other = { for: null, has: [], out: rawMu };
  step(S, dt);
  assert.equal(S.benches.benchA.for, ma);
});

test('shared parts can be left without an order, but only once each; no extra or unrequested part', () => {
  const S = farm(), p = S.players.p1, b = S.benches.benchA;
  at(S, 'benchA'); p.carry.push('mussarela', 'massa', 'massa', 'tomate');
  assert.deepEqual(benchNeeds(S, 'benchA'), ['massa', 'mussarela']);
  const puts = step(S, 1).filter(e => e.e === 'put');
  assert.deepEqual(puts.map(e => e.item).sort(), ['massa', 'mussarela']);
  assert.ok(puts.every(e => e.to === 'benchA' && e.pid === p.id));
  assert.equal(b.for, null); assert.equal(b.out, null);
  assert.deepEqual(benchNeeds(S, 'benchA'), []);
  assert.deepEqual(p.carry, ['massa', 'tomate']);
  // Shared parts already complete the simpler pizza when the first order comes in.
  order(S, mu);
  const events = step(S, dt);
  assert.deepEqual(events.filter(e => e.e === 'made').map(e => [e.at, e.item]), [['benchA', rawMu]]);
  assert.ok(p.carry.includes(rawMu));
});

test('a target stays while wanted, and can only switch when its parts are shared', () => {
  const S = farm(), b = S.benches.benchA;
  const a = order(S, ma);
  step(S, dt); assert.equal(b.for, ma);
  S.players.p1.carry.push(ma);
  const o = order(S, mu, 'tableB');
  step(S, dt); assert.equal(b.for, ma, 'another cook now has one, but the bench does not interrupt this recipe');
  S.guests.splice(S.guests.indexOf(a), 1);
  b.has.push('tomate');
  step(S, dt); assert.equal(b.for, ma, 'cannot change after accepting tomato');
  b.has.splice(0, 1, 'massa');
  step(S, dt); assert.equal(b.for, mu, 'shared dough can still be used by the new order');
  assert.deepEqual(benchNeeds(S, 'benchA'), ['mussarela']);
  assert.equal(o.want.item, mu);
});

test('two players put in parts and the last cook gets the raw pizza immediately, even with full hands', () => {
  const S = farm({ players: 2 }), [a, b] = Object.values(S.players);
  order(S, ma);
  at(S, 'benchA', a); at(S, 'benchA', b);
  a.carry.push('tomate', 'massa'); b.carry.push('uva', 'mussarela', 'pinhao', 'uva');
  step(S, dt);
  const events = step(S, 0.25);
  assert.deepEqual(events.filter(e => ['put', 'made', 'pick'].includes(e.e)).map(e => [e.e, e.pid, e.item, e.to ?? e.at ?? e.src]), [
    ['put', a.id, 'tomate', 'benchA'], ['made', undefined, rawMa, 'benchA'], ['pick', a.id, rawMa, 'benchA'],
  ]);
  assert.equal(a.jobs, 2); assert.equal(b.jobs, 1);
  assert.deepEqual(a.carry, [rawMa]);
  assert.deepEqual(b.carry, ['uva', 'pinhao', 'uva']);
  assert.deepEqual(S.benches.benchA, { for: null, has: [], out: null });

  const next = order(S, ma, 'tableB'); assert.ok(next.want);
  // Finish with the second cook this time; the first cannot take their pizza in between.
  a.carry = [rawMa, 'massa', 'tomate']; step(S, 0.55);
  b.carry.push('mussarela');
  assert.equal(b.carry.length, playerCapacity(S));
  assert.deepEqual(step(S, dt).map(e => [e.e, e.pid, e.item]), [['put', b.id, 'mussarela'], ['made', undefined, rawMa], ['pick', b.id, rawMa]]);
  assert.equal(b.carry.length, playerCapacity(S)); assert.ok(b.carry.includes(rawMa));
});

test('the benches ask for the parts of each of the four pizzas, and split orders between them', () => {
  for (const [id, { parts }] of Object.entries(recipes)) {
    const S = farm({ ids: all.slice(0, -1) });
    order(S, id); order(S, mu, 'tableB'); step(S, dt);
    assert.equal(S.benches.benchA.for, id); assert.deepEqual(benchNeeds(S, 'benchA'), parts);
    assert.equal(S.benches.benchB.for, mu); assert.deepEqual(benchNeeds(S, 'benchB'), ['massa', 'mussarela']);
  }
});

test('two cooks build and bake the four-part calabresa pizza', () => {
  const S = farm({ ids: all.slice(0, all.indexOf('tableC') + 1), players: 2 }), [a, b] = Object.values(S.players), cal = 'pizzaCalabresa';
  order(S, mu); const guest = order(S, cal, 'tableC');
  at(S, 'benchB', a); a.carry.push('massa', 'cebola');
  step(S, 0.5);
  assert.deepEqual(S.benches.benchB, { for: cal, has: ['massa', 'cebola'], out: null });
  at(S, 'benchB', b); b.carry.push('mussarela', 'calabresa', 'tomate', 'uva');
  const events = step(S, 0.5);
  assert.deepEqual(events.filter(e => e.to === 'benchB').map(e => [e.pid, e.item]), [[b.id, 'mussarela'], [b.id, 'calabresa']]);
  assert.ok(events.some(e => e.e === 'made' && e.at === 'benchB' && e.item === 'cruaCalabresa'));
  assert.deepEqual(b.carry, ['tomate', 'uva', 'cruaCalabresa']);
  at(S, 'oven', b); step(S, PLACES[place].stations.oven.time / PACE + 0.5);
  assert.ok(b.carry.includes(cal));
  at(S, 'tableC', b); step(S, 0.5);
  assert.equal(guest.ate, cal);
});

test('luzes adds 15% of every dish price to its tip, even after a long wait', () => {
  for (const item of PLACES[place].menu) for (const mood of [0, 0.6, 1]) {
    const price = ITEMS[item].price, pool = Object.hasOwn(recipes, item) ? 'tableA' : 'tubA';
    const tips = [false, true].map(lights => {
      const S = farm({ ids: all.slice(0, all.indexOf('luzes') + Number(lights)) });
      const g = order(S, item, pool); g.mood = mood;
      if (pool === 'tubA') delete g.group;
      at(S, pool); S.players.p1.carry.push(item);
      const [payment] = step(S, dt).filter(e => e.e === 'pay');
      assert.equal(payment.amount, price + payment.tip);
      const tip = Math.floor(price * (g.mood ** TIP_MOOD_EXPONENT * TIP_BASE + (lights ? 0.15 : 0)) + 1e-8);
      assert.equal(payment.tip, tip, `${item}, mood ${mood}, lights ${lights}`);
      return payment.tip;
    });
    assert.ok(Math.abs(tips[1] - tips[0] - price * 0.15) < 1);
  }
});

test('the puller stands by the pad and rests even with hungry guests and work at the pot', () => {
  const S = farm({ ids: all.slice(0, all.indexOf('burrinho')) }), { pad, cost } = unlocks.burrinho;
  Object.assign(S.players.p1, pad); S.wallet = cost;
  const unattended = awayCoins(S, 600);
  assert.ok(step(S, 3).some(e => e.e === 'unlock' && e.id === 'burrinho'));
  const h = S.helpers.find(h => h.role === 'puller'), state = () => [h.x, h.z, h.rest, h.moving, h.carry];
  assert.deepEqual(state(), [pad.x, pad.z, true, false, []]);
  assert.equal(awayCoins(S, 600), unattended);
  order(S, ma); S.machines.pot.out = 4;
  const events = step(S, 90);
  assert.ok(!events.some(e => e.hid === h.id));
  assert.deepEqual(state(), [pad.x, pad.z, true, false, []]);
});

test('oven queues four raw pizzas, bakes in order and waits with four cooked pizzas on the shelf', () => {
  const S = farm({ progress: { upgrades: { basket: 1 } } }), p = S.players.p1, oven = S.ovens.oven;
  const time = PLACES[place].stations.oven.time / PACE;
  at(S, 'oven'); p.carry.push(rawMa, rawMu, rawMu, rawMa, rawMu);
  const puts = step(S, 1).filter(e => e.e === 'put');
  assert.deepEqual(puts.map(e => e.item), [rawMa, rawMu, rawMu, rawMa]);
  assert.ok(puts.every(e => e.to === 'oven'));
  assert.deepEqual(p.carry, [rawMu]); assert.equal(p.jobs, 3);
  at(S, 'dairy');
  const baked = step(S, 4 * time).filter(e => e.e === 'made' && e.at === 'oven');
  assert.deepEqual(baked.map(e => [e.at, e.item]), [['oven', ma], ['oven', mu], ['oven', mu], ['oven', ma]]);
  assert.deepEqual(oven.out, [ma, mu, mu, ma]);
  oven.in.push(rawMa);
  assert.equal(step(S, time * 2).filter(e => e.e === 'made' && e.at === 'oven').length, 0);
  assert.deepEqual(oven.in, [rawMa]); assert.equal(oven.p, 0);
  at(S, 'oven'); p.carry = Array(5).fill('massa');
  const pick = step(S, dt).find(e => e.e === 'pick');
  assert.equal(pick.src, 'oven'); assert.equal(pick.item, ma);
  assert.deepEqual(oven.out, [mu, mu, ma]);
  const made = step(S, time + dt).find(e => e.e === 'made' && e.at === 'oven');
  assert.equal(made.item, ma); assert.equal(oven.out.length, 4);
});

function checkSeats(S) {
  const occupied = new Set();
  for (const g of S.guests) {
    if (g.st === 'leave') continue;
    const key = `${g.pool}/${g.seat}`;
    assert.ok(!occupied.has(key), `${key} assigned twice`);
    occupied.add(key);
    assert.equal(!!g.group, !!PLACES[place].stations[g.pool].group);
  }
  for (const id of ['tableA', 'tableB', 'tableC']) {
    const parties = new Set(S.guests.filter(g => g.pool === id && g.st !== 'leave').map(g => g.group));
    assert.ok(parties.size <= 1, `${id} assigned twice`);
  }
}

test('a group walks to its seats, waits for everyone to sit, and orders once; it waits forever', () => {
  const S = farm({ arrivals: true }), p = S.players.p1, rng = () => 0.999, opening = S.earned;
  step(S, 0.12, rng);
  assert.equal(S.guests.length, 1);
  assert.equal(S.guests[0].group, undefined, 'even this ticket chooses a tub for the first guest');
  const first = S.guests[0];
  let group, seatedBeforeLast = false;
  for (let i = 0; i < 24 * 15; i++) {
    step(S, dt, rng); checkSeats(S);
    group = S.guests.filter(g => g.pool === 'tableB');
    if (!group.length) continue;
    assert.equal(group.length, 3);
    if (group.some(g => g.st === 'walk')) {
      assert.ok(group.every(g => !g.want));
      if (group.some(g => g.st === 'sit')) seatedBeforeLast = true;
    } else break;
  }
  assert.ok(seatedBeforeLast, 'the guests do not reach their seats all at once');
  assert.equal(group[0].id, group[0].group);
  assert.ok(group.every(g => g.group === group[0].group));
  assert.deepEqual(first.want, { item: 'sucoUva', qty: 1, got: 0 });
  const [leader, ...others] = group;
  assert.equal(leader.st, 'wait'); assert.deepEqual(leader.want, { item: ma, qty: 1, got: 0 });
  assert.ok(others.every(g => g.st === 'sit' && g.want === null));
  assert.ok(S.guests.filter(g => g.want && !g.group).every(g => ['sucoUva', 'pinhaoQuente'].includes(g.want.item)));
  assert.ok(S.guests.filter(g => g.want && g.group).every(g => [mu, ma].includes(g.want.item)));
  step(S, 240, rng);
  assert.equal(leader.st, 'wait'); assert.equal(leader.mood, 0);
  assert.ok(others.every(g => g.st === 'sit'));
  assert.equal(S.earned, opening);
  checkSeats(S);
  at(S, 'tableB'); p.carry.push(ma);
  const events = step(S, dt, rng);
  assert.deepEqual(events.filter(e => e.e === 'serve').map(e => e.guest), [leader.id]);
  assert.deepEqual(events.filter(e => e.e === 'pay').map(e => [e.pool, e.amount, e.tip]), [['tableB', ITEMS[ma].price, 0]]);
  assert.equal(S.earned, opening + ITEMS[ma].price);
  assert.ok(group.every(g => g.st === 'happy' && g.want === null && g._happyUntil === leader._happyUntil));
  step(S, 3, rng); assert.ok(group.every(g => g.st === 'happy'));
  step(S, 2, rng); assert.ok(group.every(g => g.st === 'leave'));
  checkSeats(S);
});

test('free tub seats get one ticket each and a wholly empty table gets one; groups can also be two', () => {
  const S = farm({ arrivals: true });
  S._first = false;
  step(S, 0.12, () => 0.70); // six tub-seat tickets and two table tickets: floor(8 * .70) = 5
  assert.equal(S.guests.length, 1); assert.equal(S.guests[0].pool, 'tubB'); assert.equal(S.guests[0].seat, 2);
  // Keep a diner at seat 2 only. The other two seats at this table are not tickets.
  S.guests.push({ id: 'older', group: 'older', pool: 'tableA', seat: 2, st: 'sit', want: null });
  S._arrival = 0;
  let call = 0;
  step(S, dt, () => call++ === 0 ? 0.99 : 0.2);
  const party = S.guests.filter(g => g.pool === 'tableB');
  assert.equal(party.length, 2);
  assert.notEqual(party[0].x, party[1].x, 'group members start a little apart');
  checkSeats(S);
});

test('locked pizzas are not in the tables’ menu; tubs keep their own menu', () => {
  for (const [ids, pizzas] of [[before('pizza'), []], [through('pizza'), [mu]], [through('tomate'), [ma]]]) {
    const S = farm({ ids, arrivals: true });
    step(S, 25, () => 0.999);
    const tables = S.guests.filter(g => g.group && g.want).map(g => g.want.item);
    assert.deepEqual([...new Set(tables)], pizzas);
    assert.ok(S.guests.filter(g => g.want && !g.group).every(g => ['pinhaoQuente', 'sucoUva'].includes(g.want.item)));
  }
});

test('handsStuck knows what benches, ovens and table orders accept right now', () => {
  const S = farm(), p = S.players.p1, bench = S.benches.benchA, oven = S.ovens.oven;
  p.carry = ['massa', 'x', 'x', 'x']; assert.equal(handsStuck(S, p), false);
  bench.has.push('massa'); assert.equal(handsStuck(S, p), true);
  p.carry[0] = 'tomate'; assert.equal(handsStuck(S, p), true);
  bench.for = ma; assert.equal(handsStuck(S, p), false);
  bench.out = rawMa; assert.equal(handsStuck(S, p), true);
  p.carry[0] = rawMu; assert.equal(handsStuck(S, p), false);
  oven.in.push(rawMu, rawMu, rawMu, rawMu); assert.equal(handsStuck(S, p), true);
  p.carry[0] = mu; assert.equal(handsStuck(S, p), true);
  order(S, mu); assert.equal(handsStuck(S, p), false);
});

test('the waiter takes the ordered cooked pizza from the oven and serves the leader', () => {
  const S = farm({ players: 0 }), opening = S.earned, h = { id: 'waiter', role: 'waiter', carry: [], _cool: 0 };
  const g = order(S, ma);
  at(S, 'oven', h); S.helpers.push(h);
  S.ovens.oven.out.push(mu, ma);
  const events = step(S, 30, () => 0.5);
  assert.ok(events.some(e => e.e === 'pick' && e.hid === h.id && e.src === 'oven' && e.item === ma));
  assert.ok(events.some(e => e.e === 'serve' && e.hid === h.id && e.guest === g.id));
  assert.deepEqual(S.ovens.oven.out, [mu]); assert.equal(S.earned, opening + ITEMS[ma].price);
});

test('travel removes the kitchen outside autumn and restores open stations upon return', () => {
  const S = farm({ progress: { wallet: 39 } });
  assert.ok(view(S).benches.benchA && view(S).ovens.oven);
  S.players.p1.carry.push('massa');
  assert.ok(startTrip(S, 'p1', 'spring'));
  step(S, TRIP_SECONDS + dt);
  assert.equal(S.place, 'spring'); assert.ok(!('benches' in S) && !('ovens' in S));
  assert.deepEqual(S.players.p1.carry, []);
  assert.ok(startTrip(S, 'p1', place));
  step(S, TRIP_SECONDS + dt);
  assert.equal(S.place, place); assert.ok(S.unlocked.pizza); assert.equal(S.wallet, 39);
  assert.deepEqual(S.benches.benchA, { for: null, has: [], out: null });
  assert.deepEqual(S.ovens.oven, { in: [], out: [], p: 0 });
  const fresh = farm({ ids: [] }); assert.deepEqual(fresh.benches, {}); assert.deepEqual(fresh.ovens, {});
});

function random(seed) {
  return () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32);
}

for (const players of [1, 4]) test(`30 random autumn minutes with ${players} playing: whole coins and every part or pizza accounted for`, t => {
  const S = farm({ players, arrivals: true, progress: { upgrades: { basket: 2 } } }), rng = random(530 + players);
  const { stations } = PLACES[place];
  const goods = Object.keys(stations).filter(id => ['source', 'machine', 'bench', 'oven', 'pool'].includes(stations[id].type) && (!stations[id].unlock || S.unlocked[stations[id].unlock]));
  const byItem = Object.fromEntries(Object.entries(recipes).flatMap(([id, { raw, parts }]) => [[id, parts], [raw, parts]]));
  const parts = [...new Set(Object.values(byItem).flat())], used = Object.fromEntries(parts.map(i => [i, 0]));
  const pizzas = Object.fromEntries(Object.keys(byItem).map(i => [i, 0]));
  const raw = Object.fromEntries(Object.entries(recipes).map(([id, recipe]) => [id, recipe.raw]));
  const startingSpend = Object.values(S.pads).reduce((a, b) => a + b, 0)
    + Object.entries(S.upgrades).reduce((n, [id, lv]) => n + upgrades[id].costs.slice(0, lv).reduce((a, b) => a + b, 0), 0);
  let paid = 0, baked = 0, served = 0;
  const add = (to, item, n) => { for (const part of byItem[item] ?? (parts.includes(item) ? [item] : [])) to[part] = (to[part] || 0) + n; };
  const debit = item => { add(used, item, -1); if (Object.hasOwn(pizzas, item)) pizzas[item]--; };
  const patients = Object.values(S.players);
  for (let i = 0; i < 30 * 60; i++) {
    for (const p of patients) if (rng() < 0.66) {
      const pick = list => list[Math.floor(rng() * list.length)];
      const wants = S.guests.filter(g => g.st === 'wait' && g.want && p.carry.includes(g.want.item));
      const bench = Object.keys(S.benches).find(id => benchNeeds(S, id).some(item => p.carry.includes(item)));
      if (handsStuck(S, p) && rng() < 0.2) { at(S, 'compost', p); dropCarry(S, p.id); }
      else if (wants.length && rng() < 0.6) at(S, pick(wants).pool, p);
      else if ((p.carry.some(item => Object.values(raw).includes(item)) || S.ovens.oven.out.length && !p.carry.length) && rng() < 0.7) at(S, 'oven', p);
      else if (bench && rng() < 0.55) at(S, bench, p);
      else at(S, pick(goods), p);
    }
    for (const e of step(S, 1, rng)) {
      if (e.e === 'pay') { assert.ok(Number.isSafeInteger(e.amount)); paid += e.amount; }
      if (e.e === 'pick' && stations[e.src].part) add(used, e.item, 1);
      if (e.e === 'made' && e.at in S.benches) pizzas[e.item]++;
      if (e.e === 'made' && e.at === 'oven') { pizzas[raw[e.item]]--; pizzas[e.item]++; baked++; }
      if (e.e === 'serve' && Object.hasOwn(pizzas, e.item)) { debit(e.item); served++; }
      if (e.e === 'toss') for (const item of e.items) debit(item);
    }
    checkSeats(S);
    const stuff = [...Object.values(S.benches).flatMap(b => [...b.has, b.out]), ...S.ovens.oven.in, ...S.ovens.oven.out,
      ...patients.flatMap(p => p.carry), ...S.helpers.flatMap(h => h.carry)];
    const stock = Object.fromEntries(parts.map(i => [i, 0]));
    for (const item of stuff) add(stock, item, 1);
    assert.deepEqual(stock, used);
    for (const item in pizzas) assert.equal(stuff.filter(i => i === item).length, pizzas[item], item);
    assert.ok(Number.isSafeInteger(S.wallet) && Number.isSafeInteger(S.earned));
    assert.equal(S.earned, S.wallet + Object.values(S.piles).reduce((a, b) => a + b, 0) + startingSpend);
    assert.equal(S.earned, startingSpend + paid);
  }
  assert.ok(baked >= 8 && served >= 6, `actually used the kitchen (${baked} baked, ${served} served)`);
  t.diagnostic(`baked ${baked}, served ${served} and earned ${paid} coins`);
});

const seeds = [1, 2, 3, 4];
for (const seed of seeds) test(`Taste unlock cadence with one and two practice players (seed ${seed})`, t => {
  const runs = [1, 2].map(count => play({ place, seed, count, limit: 17 * 60 }).purchases.filter(e => e.e === 'unlock' && taste.includes(e.id)));
  for (const run of runs) {
    assert.deepEqual(run.map(e => e.id), taste);
    assert.ok(run[0].time <= 75);
    assert.ok(run.find(e => e.id === 'pizza').time <= 210);
    assert.ok(run.every((e, i) => e.time - (run[i - 1]?.time ?? 0) <= 150));
  }
  const [solo, duo] = runs.map(run => run.at(-1).time);
  assert.ok(solo >= 12 * 60 && solo <= 17 * 60);
  assert.ok(duo <= solo * 0.75);
  t.diagnostic(`solo ${solo.toFixed(0)}s, co-op ${duo.toFixed(0)}s`);
});

test('one practice player finishes the whole farm in 45 to 60 minutes', t => {
  const run = play({ place, limit: 60 * 60 }), opened = run.purchases.filter(e => e.e === 'unlock');
  assert.deepEqual(opened.map(e => e.id), all);
  assert.equal(opened.at(-1).id, ending);
  assert.ok(run.S.done && run.time >= 45 * 60 && run.time <= 60 * 60, `${run.time}s`);
  for (const dish of Object.keys(recipes)) assert.ok(run.dishes[dish] > 0, dish);
  t.diagnostic(`${(run.time / 60).toFixed(1)} minutes, ${opened.length} unlocks`);
});

for (const [id, level] of [['pinhao', 1], ['pizza', 2], ['tomate', 3]]) test(`${id} raises one player's income by at least 12% (four seeds)`, t => {
  const levels = Object.fromEntries(Object.keys(upgrades).map(id => [id, level]));
  const earned = ids => seeds.reduce((coins, seed) => {
    const run = limit => play({ place, seed, saved: { unlocked: open(ids), upgrades: levels }, limit, padsToo: false, upgrades: false }).S.earned;
    return coins + run(900) - run(60);
  }, 0);
  const old = earned(before(id)), next = earned(through(id));
  t.diagnostic(`${old} → ${next} (+${((next / old - 1) * 100).toFixed(0)}%)`);
  assert.ok(next >= old * 1.12);
});
