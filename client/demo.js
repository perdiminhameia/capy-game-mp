// Gallery for World: the fixtures with somebody walking about and made-up events. Not part of the game.
// ?view=early|middle|late|kinds|beach|beach-early &x= &z= (local player) &run=0 (stand still) &bare=1 (no buttons)
import { World } from '/world.js';
import { early, late, beach } from '/tests/fixtures.js';
import { CLOTHES, cleanLook } from '/shared/wardrobe.js';
import { STATIONS, UNLOCKS, GUEST_KINDS, COLORS, EMOTES, PLACES, placeOf } from '/shared/config.js';

export function middle() {
  const S = late(), keep = ['tree2', 'poolB', 'juicer', 'tree3', 'otter', 'poolC']; S.wallet = 540; S.unlocked = Object.fromEntries(keep.map((k) => [k, true])); S.pads = { eggs: 330 };
  const open = (id) => !STATIONS[id].unlock || S.unlocked[STATIONS[id].unlock];
  for (const k of ['sources', 'machines', 'piles']) for (const id in S[k]) if (!open(id)) delete S[k][id];
  S.piles = { poolA: 24, poolB: 60, poolC: 6 }; S.helpers = S.helpers.filter((h) => h.role === 'cashier'); S.players.p1.carry = ['orange', 'orange', 'juice']; S.players.p1.color = 'caramel'; S.players.p2.color = 'sky'; S.players.p2.emote.k = 'laugh';
  S.guests = S.guests.filter((g) => open(g.pool)); S.guests.forEach((g, i) => { if (g.want) g.want.item = i % 3 ? 'orange' : 'juice'; }); return S;
}
// a line-up of every animal and item, for judging the models
export function kinds() {
  const S = early(); S.players = {}; S.guests = []; S.unlocked = { tree2: true };
  COLORS.forEach((c, i) => { S.players['c' + i] = { id: 'c' + i, name: c, color: c, x: -3.6 + i * 1.44, z: 3.2, ry: i % 2 ? 0.5 : -0.3, moving: false, carry: [], emote: i < 3 ? { k: EMOTES[i], until: 1e9 } : null }; });
  S.players.p1 = { id: 'p1', name: 'Ana', color: 'caramel', x: 0, z: 8.3, ry: 0.4, moving: false, carry: Object.keys({ orange: 1, juice: 1, egg: 1, onsenEgg: 1, melon: 1, melonIce: 1 }), emote: null };
  GUEST_KINDS.forEach((k, i) => S.guests.push({ id: 'k' + i, kind: k, pool: 'poolD', seat: 0, x: -3.9 + i * 1.3, z: 5.6, ry: i % 2 ? 0.4 : -0.2, st: i === 3 ? 'happy' : 'walk', want: null, mood: 1 }));
  S.helpers = ['cashier', 'picker', 'waiter'].map((role, i) => ({ id: 'h' + i, role, x: -3 + i * 1.6, z: 8.3, ry: 0.2, moving: false, carry: [] })); return S;
}
// clothes on parade: ?view=clothes (each item by itself), ?view=dressed (four players in full dress)
const wearing = (list, z, moving = false) => list.map((look, i) => ({ id: 'w' + z + i, name: '', color: COLORS[i % 6], x: (i - (list.length - 1) / 2) * 1.5, z, ry: [0.35, -0.3, 0.15][i % 3], moving, carry: [], emote: null, look: cleanLook({ hat: null, ...look }) }));
export function clothes() {
  const S = early(); S.players = {}; S.guests = []; const of = (slot) => Object.keys(CLOTHES).filter((id) => CLOTHES[id].slot === slot).map((id) => ({ [slot]: id }));
  const hats = of('hat'); for (const p of [...wearing(hats.slice(0, 4), -5.9), ...wearing(hats.slice(4), -3.9), ...wearing(of('shirt'), 0.4), ...wearing(of('shoes'), 2.4)]) S.players[p.id] = p;
  S.players.p1 = { ...wearing([{}], -1.7)[0], id: 'p1' }; S.unlocked = {}; S.pads = {}; return S;
}
export function dressed() {
  const S = late(), looks = [{ hat: 'crown', shirt: 'kimono', shoes: 'petals' }, { hat: 'ducks', shirt: 'float', shoes: 'bunny' }, { hat: 'pineapple', shirt: 'hawaii', shoes: 'lights' }, { hat: 'frog', shirt: 'bee', shoes: 'boots' }];
  S.players = Object.fromEntries(looks.map((look, i) => { const id = 'p' + (i + 1); return [id, { id, name: ['Ana', 'Leo', 'Bia', 'Rui'][i], color: COLORS[i], x: [0, 1.4, -1.2, 0.3][i], z: [-4, -3, -2.6, 0.2][i], ry: 0.2 - i * 0.1, moving: false, carry: i === 1 ? ['juice', 'juice', 'egg'] : [], emote: null, look }]; })); return S;
}
const beachHere = () => beach(new URLSearchParams(location.search).get('layout') || undefined);   // &layout=3.7
export function beachEarly() {
  const S = beachHere(), c = PLACES.summer; S.wallet = 32; S.earned = 32; S.time = 5;
  S.unlocked = {}; S.pads = { palm2: 14 }; S.movers = {}; S.helpers = [];
  for (const field of ['sources', 'machines', 'piles']) for (const id in S[field]) if (c.stations[id].unlock) delete S[field][id];
  S.guests = S.guests.filter((g) => !c.stations[g.pool].unlock).slice(0, 1); S.players.p1.carry = ['coco', 'aguaCoco']; delete S.players.p2;
  return S;
}
// The whole beach at work: fifteen guests, five helpers, everything built and finished.
export function beachLate() {
  const S = beachHere(); S.done = true;
  S.helpers = [['h1', 'cashier', 2, -3], ['h2', 'picker', -5.4, 1], ['h3', 'waiter', 0.4, -5], ['h4', 'shader', 6.3, -9.1], ['h5', 'waiter', 4.4, 2.6]].map(([id, role, x, z]) => ({ id, role, x, z, ry: 1, moving: id !== 'h4', rest: false, carry: id === 'h2' ? ['coco', 'coco'] : id === 'h3' ? ['acai', 'camarao', 'queijoCoalho'] : id === 'h5' ? ['aguaCoco'] : [] }));
  S.players.p1.carry = ['tigela', 'queijo', 'camaraoCru', 'camarao']; S.players.p2.carry = ['acai', 'queijoCoalho']; Object.assign(S.players.p2, { x: -5.2, z: 8.6 });
  S.shades.chairsB = { x: -0.6, mark: -0.4, ok: true }; S.movers.truck.ry = -Math.PI / 2;
  return S;
}
// Only the first half built: up to the second waiter's pad.
export function beachHalf() {
  const S = beachHere(), c = PLACES.summer, built = ['palm2', 'tideB', 'vendor', 'freezer', 'palm3', 'arara', 'tideC', 'mico'], open = (id) => !c.stations[id].unlock || built.includes(c.stations[id].unlock);
  S.wallet = 610; S.unlocked = Object.fromEntries(built.map((k) => [k, true])); S.pads = { acai: 600 }; S.shades = {}; delete S.movers.truck;
  for (const field of ['sources', 'machines', 'piles']) for (const id in S[field]) if (!open(id)) delete S[field][id];
  S.guests = S.guests.filter((g) => open(g.pool)); S.guests.forEach((g, i) => { if (g.want) g.want.item = ['aguaCoco', 'biscoito', 'picole'][i % 3]; });
  S.helpers = S.helpers.filter((h) => h.role !== 'shader'); S.players.p1.x = 2; S.players.p1.z = 2;
  return S;
}
// The parasols have to be moved: their marks have wandered off.
export function beachSun() {
  const S = beachLate(); S.shades = { chairsA: { x: -1.3, mark: 0.9, ok: false }, chairsB: { x: 1.2, mark: -0.9, ok: false } };
  Object.assign(S.players.p1, { x: 5.2, z: -9.1, ry: 0.4, carry: [] }); Object.assign(S.helpers[3], { x: 8.3, z: -13.6 });
  return S;
}
// The truck is away, at the end of the road: only its painted place waits.
export function beachAway() {
  const S = beachLate(), truck = PLACES.summer.stations.truck; S.movers.truck = { x: truck.from, z: truck.z, ry: -Math.PI / 2, moving: false, here: false }; S.sources.truck.n = 0;
  return S;
}
const castleView = (n) => {
  const S = beachHalf(), fills = PLACES.summer.unlocks.castle.fills, ids = Object.keys(fills);
  S.unlocked = Object.fromEntries(ids.map((id) => [id, true])); S.pads.castle = ids.slice(0, Math.min(n, 15)).reduce((a, id) => a + fills[id], 0);
  S.done = n === 16; if (S.done) S.unlocked.castle = true;
  S.players.p1.carry = []; delete S.players.p2; S.guests = []; S.helpers = []; return S;
};
const views = { ...Object.fromEntries(Array.from({ length: 16 }, (_, i) => ['castle-' + i, () => castleView(i)])), 'castle-done': () => castleView(16), early, middle, late, kinds, clothes, dressed, beach: beachHere, 'beach-early': beachEarly, 'beach-late': beachLate, 'beach-half': beachHalf, 'beach-sun': beachSun, 'beach-away': beachAway }, q = new URLSearchParams(location.search), canvas = document.getElementById('c');
if (q.get('bare')) document.body.className = 'bare';
let V = (views[q.get('view')] || late)(), run = q.get('run') !== '0', t = 0; const world = new World(canvas, V.place, V.layouts); world.setLocal('p1');
const place = () => { const p = V.players.p1; if (q.has('x')) p.x = +q.get('x'); if (q.has('z')) p.z = +q.get('z'); }; place();
const fit = () => world.resize(innerWidth, innerHeight, devicePixelRatio); addEventListener('resize', fit); fit();

export const sample = () => {
  const p = V.players.p1, g = V.guests[0], at = { x: p.x, z: p.z }, summer = V.place === 'summer', cfg = placeOf(V);
  const src = summer ? 'palm1' : 'tree1', to = summer ? 'opener' : 'juicer', pool = summer ? 'tideA' : 'poolA';
  const raw = cfg.stations[src].item, dish = cfg.stations[to].to, unlock = summer ? 'freezer' : to, pour = summer ? 'palm2' : cfg.ending;
  return {
    pick: { e: 'pick', pid: 'p1', item: raw, src, ...at }, put: { e: 'put', pid: 'p1', item: raw, to, ...at }, serve: { e: 'serve', pid: 'p1', item: dish, guest: g?.id, ...at },
    pay: { e: 'pay', pool, amount: 24, tip: 6, x: cfg.stations[pool].x, z: cfg.stations[pool].z }, collect: { e: 'collect', pid: 'p1', pool, amount: 40, ...at }, made: { e: 'made', item: dish, at: to, x: cfg.stations[to].x, z: cfg.stations[to].z },
    unlock: { e: 'unlock', id: unlock, ...cfg.unlocks[unlock].pad }, upgrade: { e: 'upgrade', id: 'shoes', level: 1, ...at }, emote: { e: 'emote', pid: 'p1', k: 'heart', ...at }, pour: { e: 'pour', id: pour, pid: 'p1', ...at },
    toss: { e: 'toss', pid: 'p1', items: [dish, raw, dish], ...at }, done: { e: 'done', ...(cfg.unlocks[cfg.ending]?.pad || at) },
    honk: { e: 'honk', id: 'truck', x: PLACES.summer.stations.truck.x, z: PLACES.summer.stations.truck.z },
    join: { e: 'join', pid: 'p2', name: 'Leo', x: 1, z: -3 }, leave: { e: 'leave', pid: 'p2', name: 'Leo', x: 1, z: -3 },
    trip: { e: 'trip', pid: 'p1', to: summer ? 'spring' : 'summer', ...at }, stay: { e: 'stay', pid: 'p1', ...at }, arrive: { e: 'arrive', place: V.place ?? 'spring', ...cfg.spawn },
  };
};
const show = (v) => { V = v; world.setPlace(V.place ?? 'spring', V.layouts); world.reset(); };
const travel = () => show(V.place === 'summer' ? late() : beach());
const mixPath = (path, phase) => path[0][0] + (path[1][0] - path[0][0]) * (0.5 + phase * 0.5);
const step = (dt) => {
  t += dt; V.time += dt; V = structuredClone(V);
  if (run) { const p = V.players.p1, a = t * 0.45; p.x = Math.sin(a) * 1.5; p.z = -4 + Math.sin(a * 0.5) * 9; p.ry = Math.atan2(Math.cos(a) * 1.5, Math.cos(a * 0.5) * 4.5); p.moving = true;
    if (V.movers?.vendor) { const v = V.movers.vendor, path = PLACES.summer.stations.vendor.path; v.x = mixPath(path, Math.sin(t * 0.2)); v.ry = Math.cos(t * 0.2) >= 0 ? Math.PI / 2 : -Math.PI / 2; }
    // away: it comes, waits a moment and reverses out again
    const truck = V.movers?.truck; if (truck && truck.here === false) { const s = PLACES.summer.stations.truck, k = (t % 9) / 9, way = k < 0.4 ? 1 - k / 0.4 : k < 0.6 ? 0 : (k - 0.6) / 0.4; truck.x = s.x + (s.from - s.x) * way; truck.moving = way > 0 && way < 1; }
    for (const h of V.helpers) { h.x += Math.sin(h.ry) * dt * 2; h.z += Math.cos(h.ry) * dt * 2; if (Math.abs(h.x) > 1.7 || h.z > 8 || h.z < -8) h.ry = Math.atan2(-h.x, -h.z); } }
  world.render(V, dt);
};
Object.assign(window, { world, step, sample, views, travel, STATIONS, UNLOCKS, CLOTHES, PLACES });   // for scripts/shot-world.mjs and tests/world.test.js
Object.defineProperty(window, 'V', { get: () => V, set: (v) => { V = v; } });
if (!q.get('bare')) {
  const bar = document.getElementById('bar'), button = (label, fn) => { const b = document.createElement('button'); b.textContent = label; b.onclick = fn; bar.append(b); };
  const labels = { ...Object.fromEntries(Array.from({ length: 16 }, (_, i) => ['castle-' + i, 'Castelo: ' + i])), 'castle-done': 'Castelo: pronto', early: 'Começo', middle: 'Meio', late: 'Quase no fim', kinds: 'Bichos', clothes: 'Roupas', dressed: 'Desfile', beach: 'Praia', 'beach-early': 'Começo na praia', 'beach-late': 'Praia cheia', 'beach-half': 'Meia praia', 'beach-sun': 'Sol nas cadeiras', 'beach-away': 'Sem caminhão' };
  const actions = { pick: 'Pegar', put: 'Pôr', serve: 'Servir', pay: 'Pagar', collect: 'Recolher', made: 'Pronto', unlock: 'Abrir', upgrade: 'Melhorar', emote: 'Carinho', pour: 'Despejar', toss: 'Compostar', done: 'Festa', honk: 'Buzina', join: 'Entrou', leave: 'Saiu', trip: 'Convite', stay: 'Ficar', arrive: 'Chegada' };
  for (const k in views) button(labels[k], () => show(views[k]())); button('Viajar', travel); button('Andar', () => { run = !run; });
  for (const k in actions) button(actions[k], () => world.events([sample()[k]], V));
  let last = performance.now(), n = 0, since = last; const info = document.getElementById('info');
  const loop = (now) => { step(Math.min(0.1, (now - last) / 1000)); last = now; if (++n === 30) { const s = world.stats(); info.textContent = `${Math.round(30000 / (now - since))} quadros/s · ${s.calls} chamadas · ${(s.triangles / 1000).toFixed(1)} mil triângulos · ${s.geometries} formas · ${s.textures} texturas`; n = 0; since = now; } requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}
window.ready = true;
