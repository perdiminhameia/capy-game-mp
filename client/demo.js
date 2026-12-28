// Gallery for World: the fixtures with somebody walking about and made-up events. Not part of the game.
// ?view=early|middle|late|kinds &x= &z= (local player) &run=0 (stand still) &bare=1 (no buttons)
import { World } from '/world.js';
import { early, late } from '/tests/fixtures.js';
import { CLOTHES, cleanLook } from '/shared/wardrobe.js';
import { STATIONS, UNLOCKS, GUEST_KINDS, COLORS, EMOTES } from '/shared/config.js';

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
const views = { early, middle, late, kinds, clothes, dressed }, q = new URLSearchParams(location.search), canvas = document.getElementById('c');
if (q.get('bare')) document.body.className = 'bare';
let V = (views[q.get('view')] || late)(), run = q.get('run') !== '0', t = 0; const world = new World(canvas); world.setLocal('p1');
const place = () => { const p = V.players.p1; if (q.has('x')) p.x = +q.get('x'); if (q.has('z')) p.z = +q.get('z'); }; place();
const fit = () => world.resize(innerWidth, innerHeight, devicePixelRatio); addEventListener('resize', fit); fit();

export const sample = () => { const p = V.players.p1, g = V.guests[0], at = { x: p.x, z: p.z }; return {
  pick: { e: 'pick', pid: 'p1', item: 'orange', src: 'tree1', ...at }, put: { e: 'put', pid: 'p1', item: 'orange', to: 'juicer', ...at }, serve: { e: 'serve', pid: 'p1', item: 'juice', guest: g?.id, ...at },
  pay: { e: 'pay', pool: 'poolA', amount: 24, tip: 6, x: -4.4, z: -1.4 }, collect: { e: 'collect', pid: 'p1', pool: 'poolA', amount: 40, ...at }, made: { e: 'made', item: 'juice', at: 'juicer', x: -5.2, z: -6 },
  unlock: { e: 'unlock', id: 'juicer', x: -5.2, z: -6 }, upgrade: { e: 'upgrade', id: 'shoes', level: 1, ...at }, emote: { e: 'emote', pid: 'p1', k: 'heart', ...at }, pour: { e: 'pour', id: 'statue', pid: 'p1', ...at },
  toss: { e: 'toss', pid: 'p1', items: ['juice', 'orange', 'juice'], ...at },
  done: { e: 'done', x: 0, z: 1.8 }, join: { e: 'join', pid: 'p2', name: 'Leo', x: 1, z: -3 }, leave: { e: 'leave', pid: 'p2', name: 'Leo', x: 1, z: -3 } }; };
const step = (dt) => {
  t += dt; V.time += dt; V = structuredClone(V);
  if (run) { const p = V.players.p1, a = t * 0.45; p.x = Math.sin(a) * 1.5; p.z = -4 + Math.sin(a * 0.5) * 9; p.ry = Math.atan2(Math.cos(a) * 1.5, Math.cos(a * 0.5) * 4.5); p.moving = true;
    for (const h of V.helpers) { h.x += Math.sin(h.ry) * dt * 2; h.z += Math.cos(h.ry) * dt * 2; if (Math.abs(h.x) > 1.7 || h.z > 8 || h.z < -8) h.ry = Math.atan2(-h.x, -h.z); } }
  world.render(V, dt);
};
Object.assign(window, { world, step, sample, views, STATIONS, UNLOCKS, CLOTHES });   // for scripts/shot-world.mjs and tests/world.test.js
Object.defineProperty(window, 'V', { get: () => V, set: (v) => { V = v; } });
if (!q.get('bare')) {
  const bar = document.getElementById('bar'), button = (label, fn) => { const b = document.createElement('button'); b.textContent = label; b.onclick = fn; bar.append(b); };
  for (const k in views) button(k, () => { V = views[k](); }); button('walk', () => { run = !run; }); for (const k in sample()) button(k, () => world.events([sample()[k]], V));
  let last = performance.now(), n = 0, since = last; const info = document.getElementById('info');
  const loop = (now) => { step(Math.min(0.1, (now - last) / 1000)); last = now; if (++n === 30) { const s = world.stats(); info.textContent = `${Math.round(30000 / (now - since))} fps  ${s.calls} calls  ${(s.triangles / 1000).toFixed(1)}k tris  ${s.geometries} geo  ${s.textures} tex`; n = 0; since = now; } requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}
window.ready = true;
