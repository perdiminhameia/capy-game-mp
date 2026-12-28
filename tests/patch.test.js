// Snapshots that only tell what changed (shared/patch.js), from the simulation to the phone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import * as realSim from '../shared/sim.js';
import { COLORS, PLACES, PROTOCOL } from '../shared/config.js';
import { PLAYER_NAMES } from '../shared/names.js';
import { changes, patched } from '../shared/patch.js';
import { createGameServer } from '../server/app.js';
import { createRoom } from '../server/room.js';
import { launch } from '../scripts/pw.mjs';
import { connect, make, sleep, start as startPublic, tempDir, until, within } from './public-helpers.js';

const json = (v) => JSON.parse(JSON.stringify(v));
function freeze(v) {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); Object.values(v).forEach(freeze); }
  return v;
}
const random = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const built = (place) => ({
  wallet: 5000, earned: 90000, time: 2000, unlocked: Object.fromEntries(Object.keys(PLACES[place].unlocks).filter((id) => id !== PLACES[place].ending).map((id) => [id, true])),
  upgrades: Object.fromEntries(Object.keys(PLACES[place].upgrades).map((id) => [id, 1])),
});
const LATE = { ...built('spring'), place: 'spring', open: ['spring', 'summer'], doneIn: ['spring'], places: { summer: built('summer') } };

test('every kind of change arrives, and the view before stays as it was', () => {
  const cases = [
    [{ a: 1 }, { a: 1 }], [{ a: 1 }, { a: 2 }], [{ a: 1 }, {}], [{}, { a: 0 }], [{ a: 1 }, { a: null }], [{ a: null }, { a: 1 }], [{ a: null }, { a: { b: 1 } }], [{ a: { b: 1 } }, { a: null }],
    [{ a: '' }, { a: false }], [{}, { a: null }], [{ a: [] }, { a: {} }], [{ a: {} }, { a: [] }], [{ a: { b: 1, c: { d: 2 } } }, { a: { c: { d: 3, e: [] } } }],
    [{ a: [1, 2] }, { a: [2, 1] }], [{ a: [[1], [2]] }, { a: [[1], [3]] }], [{ a: [null] }, { a: [] }],
    [{ l: [{ id: 'x', n: 1 }, { id: 'y' }] }, { l: [{ id: 'x', n: 2 }, { id: 'y' }] }], [{ l: [{ id: 'x' }, { id: 'y' }] }, { l: [{ id: 'y' }, { id: 'x' }] }],
    [{ l: [{ id: 'x' }, { id: 'y' }] }, { l: [{ id: 'y', n: 1 }] }], [{ l: [{ id: 'x' }] }, { l: [{ id: 'x' }, { id: 'z', n: { m: 1 } }] }], [{ l: [{ id: 'x' }] }, { l: [] }], [{ l: [] }, { l: [{ id: 'x' }] }],
    [{ l: [{ id: 'x' }, { id: 'x', n: 1 }] }, { l: [{ id: 'x' }, { id: 'x', n: 2 }] }], [{ l: [{ n: 1 }] }, { l: [{ n: 2 }] }], [{ l: [{ id: 'x' }] }, { l: ['x'] }],
  ];
  for (const [from, to] of cases) {
    const label = JSON.stringify([from, to]), change = changes(freeze(from), freeze(to));
    assert.equal(change === undefined, JSON.stringify(from) === JSON.stringify(to), label);
    assert.deepEqual(patched(freeze(json(from)), change === undefined ? undefined : json(change)), to, label);
  }
});

test('a change that does not belong to the view is refused instead of showing nonsense', () => {
  assert.throws(() => patched({}, { a: { b: 1 } }));
  assert.throws(() => patched({ l: [{ id: 'x' }] }, { l: { at: { y: { n: 1 } }, ids: ['x', 'y'] } }));
  assert.throws(() => patched(undefined, { time: 2 }));
});

test('a long game, journeys and people coming and going: the phone always has exactly what the server sees', () => {
  for (const seed of [1, 2, 3]) {
    const rng = random(seed), S = realSim.createState(json(LATE));
    let there = null, here = null, whole = 0, told = 0, places = new Set();
    const inside = new Set();
    for (let i = 0; i < 24 * 240; i++) {
      const id = `player-${Math.floor(rng() * 4)}`;
      if (rng() < 0.01) { if (inside.has(id)) { realSim.removePlayer(S, id); inside.delete(id); } else { realSim.addPlayer(S, { id, name: 'Ana', color: COLORS[Math.floor(rng() * 6)] }); inside.add(id); } }
      if (inside.has(id)) {
        if (rng() < 0.6) realSim.movePlayer(S, id, { x: rng() * 16 - 8, z: rng() * 28 - 17, ry: rng() * 6, moving: rng() < 0.7 });
        if (rng() < 0.01) realSim.emote(S, id, 'heart');
        if (rng() < 0.01) realSim.wear(S, id, { hat: rng() < 0.5 ? null : 'cap' });
        if (rng() < 0.002) realSim.startTrip(S, id, S.place === 'summer' ? 'spring' : 'summer');
      }
      realSim.step(S, 1 / 24, rng);
      if (i % 2) continue;
      const view = freeze(realSim.view(S)); places.add(view.place);
      const change = here && json(changes(here, view) ?? {});
      there = freeze(here ? patched(there, change) : json(view)); here = view;
      whole += JSON.stringify(view).length; told += JSON.stringify(change).length;
      assert.deepEqual(there, json(view));
      assert.deepEqual(there.guests.map((g) => g.id), view.guests.map((g) => g.id), 'in the same order');
    }
    assert.equal(places.size, 2, 'the journey was part of it');
    assert.ok(told < whole / 4, `${told} of ${whole}`);
  }
});

test('views have at most two decimals, whole numbers of any size, and nothing private', () => {
  const S = realSim.createState(json(LATE)); realSim.addPlayer(S, { id: '_ana-1234', name: 'Ana', color: COLORS[0] });
  S.wallet = Number.MAX_SAFE_INTEGER; Object.assign(S.players['_ana-1234'], { x: -1.23456, z: 2.999, ry: 1e-9 });
  const view = realSim.view(S), p = view.players['_ana-1234'];
  assert.deepEqual([view.wallet, p.x, p.z, p.ry], [Number.MAX_SAFE_INTEGER, -1.23, 3, 0]);
  (function look(v, key) { if (v && typeof v === 'object') for (const k in v) { assert.ok(k[0] !== '_' || key === 'players', k); look(v[k], k); } })(view);
});

// Puts together what a page would have.
function phone(patches) {
  const socket = { readyState: 1, bufferedAmount: 0, seen: [], raw: [], close() {}, S: null, send(text) {
    const m = JSON.parse(text); socket.raw.push(m); socket.S = m.D ? patched(socket.S, m.D) : m.S; socket.seen.push({ S: socket.S, ev: m.ev });
  } };
  socket.enter = (room, id) => { socket.S = json(room.join(socket, { id, name: 'Ana', color: COLORS[0], patches }).S); };
  return socket;
}
test('new pages, old pages and a page that is too slow for a while all see the same, and no event is lost or told twice', async (t) => {
  let S, n = 0;
  const views = new Map();
  const sim = { ...realSim, createState: (saved) => (S = realSim.createState(saved)),
    step: (s, dt) => [...realSim.step(s, dt), { e: 'n', n: ++n }],
    view: (s) => { const view = realSim.view(s); views.set(n, json(view)); return view; } };
  const dataDir = await tempDir(), now = Date.now();
  await fs.writeFile(path.join(dataDir, 'save.json'), JSON.stringify({ version: 1, savedAt: now, emptySince: now, state: LATE }));
  const room = await createRoom({ info: { id: 'x' }, dataDir, sim, now: Date.now, mono: () => performance.now(), fsp: fs, log() {} });
  t.after(() => room.shutdown());
  const [fresh, old, slow] = [phone(true), phone(false), phone(true)];
  fresh.enter(room, 'fresh-1'); old.enter(room, 'old-1'); slow.enter(room, 'slow-1');
  await until(() => slow.seen.length > 5, 'all hear');
  slow.bufferedAmount = 1e9;
  const before = slow.seen.length;
  await sleep(600); realSim.startTrip(S, 'fresh-1', 'summer'); S.trip.left = 0.1;
  await until(() => fresh.S.place === 'summer', 'arrival');
  assert.ok(slow.seen.length <= before + 1);
  slow.bufferedAmount = 0;
  await until(() => slow.S.place === 'summer' && slow.seen.length > before + 5, 'the slow one hears again');
  for (const socket of [fresh, old, slow]) for (const { S: seen, ev } of socket.seen) assert.deepEqual(seen, views.get(ev.findLast((e) => e.e === 'n').n));
  assert.ok(fresh.raw.every((m) => m.D && !m.S) && old.raw.every((m) => m.S && !m.D));
  const numbers = (socket) => socket.seen.flatMap(({ ev }) => ev).filter((e) => e.e === 'n').map((e) => e.n);
  assert.deepEqual(numbers(old).slice(-20), numbers(fresh).slice(-20));
  for (const socket of [fresh, slow]) { const heard = numbers(socket); assert.equal(new Set(heard).size, heard.length); assert.deepEqual(heard, [...heard].sort((a, b) => a - b)); }
});

async function home(t) {
  const srv = await createGameServer({ port: 0, host: '127.0.0.1', dataDir: await tempDir(), sim: realSim, logger() {} });
  t.after(() => within(srv.close(), 5000, 'close').catch(() => {}));
  return srv;
}
for (const kind of ['home', 'public']) test(`${kind} server: only a page that asks for changes gets them`, async (t) => {
  const { port } = kind === 'home' ? await home(t) : await startPublic(t, { sim: realSim }), room = kind === 'home' ? undefined : await make(port);
  for (const [patches, field, other] of [[true, 'D', 'S'], [undefined, 'S', 'D'], ['yes', 'S', 'D']]) {
    const c = await connect(port);
    c.send({ t: 'join', v: PROTOCOL, id: `player-${patches}`, name: PLAYER_NAMES[0], color: COLORS[0], room, patches });
    await c.until((m) => m.t === 'welcome' && m.S, 'welcome');
    const snap = await c.until((m) => m.t === 'snap', 'snap'); assert.ok(snap[field] && !snap[other], String(patches));
  }
});

test('in a browser: the real page plays on changes alone, and a broken one brings it back with everything', async (t) => {
  const srv = await home(t), browser = await launch(); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } }), errors = [], sockets = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('websocket', (ws) => { const frames = []; sockets.push(frames); ws.on('framereceived', ({ payload }) => frames.push(JSON.parse(payload))); });
  await page.addInitScript(() => { const real = JSON.parse; JSON.parse = (text, ...more) => { const m = real(text, ...more); if (window.breakNext && m?.D) { window.breakNext = false; m.D = { players: { nobody: { x: 1 } } }; } return m; }; });
  await page.goto(`http://127.0.0.1:${srv.port}/`);
  await page.locator('#name').fill('Ana'); await page.locator('#join button[type=submit]').click();
  const plays = (i) => until(() => sockets[i]?.filter((m) => m.t === 'snap').length > 10, 'snapshots');
  await plays(0);
  assert.ok(sockets[0].filter((m) => m.t === 'snap').every((m) => m.D && !m.S));
  await page.evaluate(() => { window.breakNext = true; });
  await plays(1);
  assert.equal(sockets[1][0].t, 'welcome');
  assert.deepEqual(errors, []);
});
