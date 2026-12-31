// Example views of S for building and testing the client without a server. Browser and Node.
import { STATIONS, UNLOCKS, UPGRADES, placeOf } from '../shared/config.js';
const player = (id, name, color, x, z, carry = []) => ({ id, name, color, x, z, ry: 0, moving: false, carry, emote: null });
const base = () => ({ time: 5, wallet: 12, earned: 12, unlocked: {}, pads: {}, upgrades: {}, players: {}, helpers: [], guests: [], sources: {}, machines: {}, piles: {}, done: false });
export function early() {
  const S = base();
  S.players = { p1: player('p1', 'Ana', 'caramel', 0, -4, ['orange', 'orange']) };
  S.sources.tree1 = { n: 3, p: 0.4 }; S.piles.poolA = 9; S.pads.tree2 = 10;
  S.guests = [{ id: 'g1', kind: 'rabbit', pool: 'poolA', seat: 0, x: -5.9, z: -1.4, ry: 0, st: 'wait', want: { item: 'orange', qty: 1, got: 0 }, mood: 0.9 }];
  return S;
}
export function late() {
  const S = base(); S.wallet = 12845; S.earned = 88000; S.time = 1500;
  for (const id in UNLOCKS) if (id !== 'statue') S.unlocked[id] = true;
  for (const id in UPGRADES) S.upgrades[id] = 2;
  S.pads.statue = 2100;
  S.players = { p1: player('p1', 'Ana', 'rose', 0, -4, ['orange', 'juice', 'onsenEgg', 'melonIce', 'melon', 'egg']), p2: player('p2', 'Leo', 'cocoa', 1.2, 8, ['juice', 'juice']) };
  S.players.p2.emote = { k: 'heart', until: 1502 };
  S.helpers = [['h1', 'cashier', 0.8, 3], ['h2', 'picker', -3, -9], ['h3', 'waiter', 1, -3], ['h4', 'picker', 3, -9], ['h5', 'waiter', -1, 2]]
    .map(([id, role, x, z]) => ({ id, role, x, z, ry: 1, moving: true, rest: false, carry: role === 'cashier' ? [] : ['melon', 'melon'] }));
  Object.assign(S.helpers[4], { moving: false, rest: true, carry: [] });
  const kinds = ['rabbit', 'fox', 'panda', 'frog', 'bear', 'cat', 'duck'], items = ['orange', 'juice', 'onsenEgg', 'melonIce']; let n = 0;
  for (const id in STATIONS) {
    const s = STATIONS[id];
    if (s.type === 'source') S.sources[id] = { n: s.max - 1, p: 0.5 };
    if (s.type === 'machine') S.machines[id] = { in: 5, out: 4, p: 0.6 };
    if (s.type === 'pool') { S.piles[id] = 140; s.seats.forEach(([dx, dz], seat) => { const i = n++;
      S.guests.push({ id: 'g' + i, kind: kinds[i % 7], pool: id, seat, x: s.x + dx, z: s.z + dz, ry: 0, st: i % 5 === 4 ? 'happy' : 'wait', want: i % 5 === 4 ? null : { item: items[i % 4], qty: 1 + (i % 4), got: 0 }, mood: 1 - i / 12 }); }); }
  }
  S.guests.push({ id: 'gw', kind: 'frog', pool: 'poolA', seat: 1, x: 0, z: 9, ry: Math.PI, st: 'walk', want: null, mood: 1 });
  return S;
}
// The beach with everything built that there is so far. layout: how it stands, one of LAYOUTS.
export function beach(layout) {
  const S = { ...base(), place: 'summer', ...(layout && { layouts: { summer: layout } }), doneIn: ['spring'], trip: null, movers: {}, shades: {} }, { stations, unlocks, guests, menu } = placeOf(S);
  S.wallet = 940; S.earned = 4200; S.time = 900;
  for (const id in unlocks) S.unlocked[id] = true;
  S.players = { p1: player('p1', 'Ana', 'rose', 0, -2, ['coco', 'aguaCoco', 'picole', 'biscoito']), p2: player('p2', 'Leo', 'cocoa', -5, 6, ['coco', 'coco']) };
  S.helpers = [['h1', 'cashier', 2, -4], ['h2', 'picker', -5, 1], ['h3', 'waiter', 0, -5], ['h4', 'shader', 6.7, -9.2]].map(([id, role, x, z]) => ({ id, role, x, z, ry: 1, moving: true, rest: false, carry: ['cashier', 'shader'].includes(role) ? [] : ['coco', 'coco'] }));
  let n = 0;
  for (const id in stations) {
    const s = stations[id];
    if (['source', 'vendor', 'truck', 'net'].includes(s.type)) S.sources[id] = { n: (s.max || s.load) - 1, p: 0.5 };
    if (s.shade) S.shades[id] = { x: 0.6, mark: 0.9, ok: true };
    if (s.type === 'truck') S.movers[id] = { x: s.x, z: s.z, ry: -Math.PI / 2, moving: false, here: true };
    if (s.type === 'vendor') S.movers[id] = { x: 1, z: s.z, ry: Math.PI / 2, moving: true };
    if (s.type === 'machine') S.machines[id] = { in: 5, out: 4, p: 0.6 };
    if (s.type === 'pool') { S.piles[id] = 60; s.seats.forEach(([dx, dz], seat) => { const i = n++;
      S.guests.push({ id: 'g' + i, kind: guests[i % guests.length], pool: id, seat, x: s.x + dx, z: s.z + dz, ry: 0, st: i % 5 === 4 ? 'happy' : 'wait', want: i % 5 === 4 ? null : { item: menu[i % menu.length], qty: 1 + (i % 3), got: 0 }, mood: 1 - i / 12 }); }); }
  }
  S.guests.push({ id: 'gw', kind: 'turtle', pool: 'tideA', seat: 1, x: 0, z: 9, ry: Math.PI, st: 'walk', want: null, mood: 1 });
  return S;
}

// The full farm kitchen, with three groups waiting and all four pizzas in the kitchen or on order.
export function autumn() {
  const S = { ...base(), place: 'autumn', layouts: {}, doneIn: ['spring', 'summer'], open: [], trip: null, benches: {}, ovens: {}, feasts: {} };
  const { stations, unlocks, guests } = placeOf(S), orders = { tableA: 'pizzaMucarela', tableB: 'pizzaBanana', tableC: 'pizzaCalabresa' };
  S.time = 880; S.wallet = 490; S.earned = 7400;
  for (const id in unlocks) if (id !== 'forno') S.unlocked[id] = true;
  S.pads.forno = 1500;
  S.players = { p1: player('p1', 'Ana', 'caramel', -4, -9, ['massa', 'mussarela', 'tomate']), p2: player('p2', 'Leo', 'cocoa', 0.5, 2.6, ['sucoUva', 'pinhaoQuente']) };
  S.helpers = [
    { id: 'h-gralha', role: 'cashier', x: -0.8, z: 7.5, ry: 1, moving: true, rest: false, carry: [] },
    { id: 'h-cutia', role: 'picker', x: 2.5, z: -7.7, ry: 0, moving: true, rest: false, carry: ['pinhao', 'pinhao'] },
    { id: 'h-gamba', role: 'waiter', x: 3.4, z: 10, ry: 0, moving: false, rest: true, carry: [] },
    { id: 'h-gamba2', role: 'waiter', x: 7.3, z: 6.2, ry: 1, moving: true, rest: false, carry: ['pinhaoQuente'] },
    { id: 'h-cutia2', role: 'picker', x: 5.2, z: -10.3, ry: 1, moving: true, rest: false, carry: ['pinhao'] },
    { id: 'h-burrinho', role: 'puller', ...unlocks.burrinho.pad, ry: 0, moving: false, rest: true, carry: [] },
  ];
  for (const [id, s] of Object.entries(stations)) {
    if (s.type === 'source') S.sources[id] = { n: s.max - 1, p: 0.5 };
    if (s.type === 'machine') S.machines[id] = { in: 3, out: 3, p: 0.5 };
    if (s.type === 'bench') S.benches[id] = id === 'benchA' ? { for: 'pizzaMarguerita', has: ['massa', 'tomate'], out: null } : { for: 'pizzaCalabresa', has: ['massa', 'calabresa'], out: null };
    if (s.type === 'oven') S.ovens[id] = { in: ['cruaMucarela', 'cruaMarguerita'], out: ['pizzaMucarela'], p: 0.45 };
    if (s.type === 'feast') {
      const parts = ['massa', 'mussarela', 'tomate', 'banana', 'calabresa', 'cebola'];
      S.feasts[id] = { st: 'order', need: Object.fromEntries(parts.map(part => [part, 2])), has: Object.fromEntries(parts.map(part => [part, 1])), x: s.cart.start, p: 0, left: 0 };
      S.piles[id] = 0;
    }
    if (s.type === 'pool' || s.type === 'feast') {
      S.piles[id] = s.group ? 0 : 50;
      s.seats.forEach(([dx, dz], seat) => {
        const leader = !s.group || seat === 0, i = S.guests.length;
        S.guests.push({ id: `g${i}`, kind: guests[i % guests.length], pool: id, seat, x: s.x + dx, z: s.z + dz, ry: 0,
          ...(s.group && { group: `g${i - seat}` }), st: leader ? 'wait' : 'sit', mood: 0.7,
          want: leader ? { item: s.type === 'feast' ? 'pizzaGigante' : s.group ? orders[id] : s.menu[i % 2], qty: s.group ? 1 : seat + 1, got: 0 } : null });
      });
    }
  }
  return S;
}

// The cart and its guests at each stop; away is returning to its starting place.
export function autumnFeast(st) {
  const S = autumn(), { cart, pause } = placeOf(S).stations.festa, f = S.feasts.festa;
  f.st = st;
  if (st === 'order') return S;
  if (st === 'away') {
    f.need = {}; f.has = {}; f.x = cart.table - 1; f.left = pause / 2;
    S.guests = S.guests.filter(g => g.pool !== 'festa');
    return S;
  }
  f.has = { ...f.need };
  f.x = { toOven: (cart.start + cart.oven) / 2, bake: cart.oven, toTable: (cart.oven + cart.table) / 2, eat: cart.table }[st];
  f.p = st === 'bake' ? 0.55 : st === 'toTable' || st === 'eat' ? 1 : 0;
  if (st === 'eat') {
    S.piles.festa = 900;
    for (const g of S.guests) if (g.pool === 'festa') {
      if (g.id === g.group) g.ate = 'pizzaGigante';
      g.st = 'happy'; g.want = null;
    }
  }
  return S;
}
