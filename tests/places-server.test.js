// Rooms that travel, on both servers: messages, snapshots, save files, restarts (docs/SPEC.md, Places).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import * as realSim from '../shared/sim.js';
import { COLORS, PLACES, PROTOCOL, TRIP_SECONDS, UNLOCKS } from '../shared/config.js';
import { patched } from '../shared/patch.js';
import { createGameServer } from '../server/app.js';
import { createRoom } from '../server/room.js';
import { NAME, connect, enter, exists, readJson, sleep, start as startPublic, tempDir, until, within, writeRoom } from './public-helpers.js';

const ID = 'abcdefgh12345678';
const { summer } = PLACES;
// As version 5 left it on the disk.
const FINISHED = {
  wallet: 2345, earned: 31873, unlocked: Object.fromEntries(Object.keys(UNLOCKS).map((id) => [id, true])), pads: Object.fromEntries(Object.entries(UNLOCKS).map(([id, u]) => [id, u.cost])),
  upgrades: { shoes: 4, basket: 3, soil: 2, machines: 3, service: 2, helpers: 2 },
  machines: { juicer: { in: 12, out: 8, p: 0 }, steamer: { in: 0, out: 8, p: 0 }, icebar: { in: 0, out: 8, p: 0 } }, piles: { poolA: 0, poolB: 0, poolC: 0, poolD: 0 }, time: 2210.5, done: true,
};
const YOUNG = { ...FINISHED, unlocked: { tree2: true }, pads: { tree2: UNLOCKS.tree2.cost }, upgrades: {}, machines: {}, piles: { poolA: 0 }, done: false };
const envelope = (state, savedAt = Date.now()) => ({ version: 1, savedAt, emptySince: savedAt, state });
const all = (part) => part.wallet + Object.values(part.piles).reduce((a, b) => a + b, 0);
// The real game on a short way; `states`: every state it ever made.
function quickSim(seconds = 0.3) {
  const states = [];
  return { ...realSim, states, createState: (...from) => { const S = realSim.createState(...from); states.push(S); return S; },
    startTrip: (S, pid, to) => { const goes = realSim.startTrip(S, pid, to); if (goes) S.trip.left = seconds; return goes; } };
}
async function home(t, { state, dataDir, sim = quickSim() } = {}) {
  dataDir ??= await tempDir();
  if (state) await fs.writeFile(path.join(dataDir, 'save.json'), JSON.stringify(envelope(state)));
  const srv = await createGameServer({ port: 0, host: '127.0.0.1', dataDir, sim, logger: () => {} });
  t.after(() => within(srv.close(), 5000, 'close').catch(() => {}));
  return { srv, port: srv.port, dataDir, sim };
}
async function comeIn(port, id = 'player-ana') {
  const c = await connect(port);
  c.send({ t: 'join', v: PROTOCOL, id, name: 'Ana', color: COLORS[0] });
  c.msg = await c.until((m) => m.t === 'welcome', 'welcome');
  // Resolves when the server has dealt with everything sent before; to how often it complained so far.
  c.settled = async () => { const n = c.asked = (c.asked ?? 0) + 1; c.send({ t: 'ping', n }); await c.until((m) => m.t === 'pong' && m.n === n, 'pong'); return c.seen.filter((m) => m.t === 'err').length; };
  c.now = () => c.seen.findLast((m) => m.t === 'snap').S;
  return c;
}
const isAt = (place) => (m) => m.t === 'snap' && m.S.place === place;

test('a finished spring of the version before travels, is on the disk at once, and a restart finds it at the beach', async (t) => {
  const first = await home(t, { state: FINISHED });
  const ana = await comeIn(first.port), leo = await comeIn(first.port, 'player-leo');
  assert.deepEqual([ana.msg.S.place, ana.msg.S.doneIn, ana.msg.S.trip, ana.msg.S.wallet], ['spring', ['spring'], null, 2345]);
  assert.equal(await exists(first.dataDir, 'save.bak.json'), false);
  ana.send({ t: 'travel', to: 'summer' });
  const told = await leo.until((m) => m.t === 'snap' && m.S.trip, 'the trip'); assert.deepEqual([told.S.trip.to, told.S.trip.by], ['summer', 'player-ana']);
  const there = await leo.until(isAt('summer'), 'arrival');
  assert.deepEqual([there.S.wallet, there.S.trip, Object.keys(there.S.players).length], [0, null, 2]);
  assert.ok(there.ev.some((e) => e.e === 'arrive' && e.place === 'summer'));
  const { state } = await until(async () => { const save = await readJson(first.dataDir, 'save.json'); return save.state.place === 'summer' && save; }, 'saved on arrival, long before the next regular save');
  const top = ({ place, places, ...rest }) => rest;
  assert.deepEqual({ ...top(state), wallet: 0, machines: 0, piles: 0, time: 0, earned: 0 }, { ...FINISHED, wallet: 0, machines: 0, piles: 0, time: 0, earned: 0 });
  assert.equal(all(state) - state.earned, all(FINISHED) - FINISHED.earned);
  for (const file of ['save.json', 'save.bak.json']) assert.equal((await readJson(first.dataDir, file)).version, 1, file);
  await within(first.srv.close(), 5000, 'close');
  const last = (await readJson(first.dataDir, 'save.json')).state;
  const second = await home(t, { dataDir: first.dataDir }), again = await comeIn(second.port);
  assert.equal(again.msg.S.place, 'summer'); assert.deepEqual(again.msg.S.doneIn, ['spring']);
  assert.equal(all(again.msg.S), all(last.places.summer));
  again.send({ t: 'travel', to: 'spring' });
  const back = await again.until(isAt('spring'), 'back');
  assert.equal(all(back.S), all(last)); assert.deepEqual(back.S.unlocked, FINISHED.unlocked);
});

test('a server that stops during a trip, or right at its end, keeps every coin of both places', async (t) => {
  for (const wait of [0, 150, 280, 300, 320, 340, 400]) {
    const beach = { wallet: 70, earned: 70, unlocked: {}, pads: {}, upgrades: {}, machines: {}, piles: { tideA: 5 }, time: 9, done: false };
    const { srv, port, dataDir } = await home(t, { state: { ...FINISHED, places: { summer: beach } } }), ana = await comeIn(port);
    ana.send({ t: 'travel', to: 'summer' });
    await ana.until((m) => m.t === 'snap' && m.S.trip, 'the trip'); await sleep(wait);
    await within(srv.close(), 5000, 'close');
    const { state } = await readJson(dataDir, 'save.json');
    assert.equal(all(state) - state.earned, all(FINISHED) - FINISHED.earned, `after ${wait} ms`);
    assert.equal(all(state.places.summer), 75);
  }
});

test('no message gets a room to a place that is not open', async (t) => {
  const { port, sim } = await home(t, { state: YOUNG }), ana = await comeIn(port), [S] = sim.states;
  let refused = 0;
  for (const to of ['summer', 'spring']) { ana.send({ t: 'travel', to }); assert.equal(await ana.settled(), refused, `${to}: nothing happens`); }
  for (const to of ['winter', '__proto__', 'constructor', '', null, undefined, 7, ['summer'], { to: 'summer' }]) { ana.send({ t: 'travel', to }); assert.equal(await ana.settled(), ++refused, JSON.stringify(to)); }
  for (const extra of [{ place: 'summer' }, { doneIn: ['spring'] }, { in: 'summer' }]) { ana.send({ t: 'travel', to: 'summer', ...extra }); assert.equal(await ana.settled(), refused); }
  ana.send({ t: 'stay' }); assert.equal(await ana.settled(), refused);
  assert.equal(S.trip, null); await sleep(500); assert.equal(S.place, 'spring');
  ana.send({ t: 'emote', k: 'wave' }); await ana.until((m) => m.t === 'snap' && m.ev.some((e) => e.e === 'emote'), 'plays on');
});

test('who loses the connection while walking and comes back stands: the hands work again without a further word', async (t) => {
  const { port, sim } = await home(t, { state: { ...YOUNG, piles: {} } }), ana = await comeIn(port), [S] = sim.states;
  S._arrival = 1e9;
  const p = S.players['player-ana']; Object.assign(p, { x: UNLOCKS.tree2.pad.x + 1.6, z: UNLOCKS.tree2.pad.z });
  ana.send({ t: 'move', x: p.x, z: p.z, ry: 0, moving: true }); await ana.settled(); await sleep(400);
  assert.deepEqual(p.carry, [], 'walking, as far as anybody knows');
  await comeIn(port);
  await until(() => p.carry.length === 4, 'the hands fill');
});

test('anybody can stop a trip with a message', async (t) => {
  const { port, sim } = await home(t, { state: FINISHED, sim: quickSim(TRIP_SECONDS) }), ana = await comeIn(port), leo = await comeIn(port, 'player-leo');
  ana.send({ t: 'travel', to: 'summer' }); await leo.until((m) => m.t === 'snap' && m.ev.some((e) => e.e === 'trip' && e.pid === 'player-ana' && e.to === 'summer'), 'trip');
  leo.send({ t: 'stay' }); await ana.until((m) => m.t === 'snap' && m.ev.some((e) => e.e === 'stay' && e.pid === 'player-leo'), 'stay');
  assert.equal(sim.states[0].trip, null);
});

test('what was meant for the place the room has left does nothing, and is no error', async (t) => {
  const { port, sim } = await home(t, { state: { ...FINISHED, place: 'summer', places: { summer: { wallet: 500, earned: 500 } } } }), ana = await comeIn(port), [S] = sim.states;
  const p = S.players['player-ana'], { x, z } = p; p.carry = ['coco']; Object.assign(S, { _arrival: 1e9 });
  const stray = [{ t: 'move', x: 3, z, ry: 0, moving: true }, { t: 'buy', id: 'shoes' }, { t: 'drop' }];
  await sleep(200);
  for (const more of [{}, { in: 'spring' }, { in: 'winter' }]) for (const m of stray) ana.send({ ...m, ...more });
  assert.equal(await ana.settled(), 0);
  assert.deepEqual([p.x, p.z, S.wallet, S.upgrades], [x, z, 500, {}]);
  let bad = 0;
  for (const where of [7, null, {}, ['summer']]) for (const m of stray) { ana.send({ ...m, in: where }); assert.equal(await ana.settled(), ++bad, JSON.stringify(where)); }
  assert.deepEqual([p.x, S.wallet], [x, 500]);
  for (const m of stray) ana.send({ ...m, in: 'summer' });
  await ana.settled();
  assert.ok(p.x > x); assert.equal(S.wallet, 500 - summer.upgrades.shoes.costs[0]);
  const c = summer.stations.compost; Object.assign(p, { x: c.x + 1.2, z: c.z, carry: ['coco'] });
  ana.send({ t: 'drop' }); await ana.settled(); assert.equal(p.carry.length, 1);
  ana.send({ t: 'drop', in: 'summer' }); await ana.settled(); assert.equal(p.carry.length, 0);
});

test('events are told with a state of the place where they happened, also to a slow phone', async (t) => {
  for (const begin of [4, 5]) { // a snapshot is due after every second step: the trip ends on one, or between two
    let steps = 0;
    const sim = { ...realSim, step(S, dt) { // something happens in every step
      const ev = realSim.step(S, dt);
      if (++steps === begin) { realSim.startTrip(S, 'player-fast', 'summer'); S.trip.left = 0.2; }
      return [...ev, { e: 'made', from: S.place }];
    } };
    const dataDir = await tempDir(); await fs.writeFile(path.join(dataDir, 'save.json'), JSON.stringify(envelope(FINISHED)));
    const room = await createRoom({ info: { id: 'x' }, dataDir, sim, now: Date.now, mono: () => performance.now(), fsp: fs, log() {} });
    t.after(() => room.shutdown());
    const [fast, slow] = ['fast', 'slow'].map((id) => { // sockets that only write down
      const socket = { readyState: 1, bufferedAmount: id === 'slow' ? 1e9 : 0, seen: [], send: (text) => socket.seen.push(JSON.parse(text)), close() {} };
      room.join(socket, { id: `player-${id}`, name: id, color: COLORS[0] });
      return socket;
    });
    await until(() => fast.seen.some((m) => m.S.place === 'summer'), 'arrival');
    slow.bufferedAmount = 0;
    await until(() => slow.seen.length > 2, 'the slow phone hears again');
    for (const { S, ev } of [...fast.seen, ...slow.seen]) for (const e of ev) if (e.from) assert.equal(e.from, S.place);
    const told = (socket, e) => socket.seen.some(({ S, ev }) => S.place === (e === 'arrive' ? 'summer' : 'spring') && ev.some((x) => x.e === e));
    assert.deepEqual([told(fast, 'trip'), told(fast, 'arrive'), told(slow, 'arrive')], [true, true, true]);
    assert.equal(fast.seen.flatMap(({ ev }) => ev).filter((e) => e.from === 'spring').length, begin + 5, 'nothing of spring is lost');
  }
});

test('what somebody did in the last moment before the journey is not told with the new place', async () => {
  const dataDir = await tempDir(), got = [];
  await fs.writeFile(path.join(dataDir, 'save.json'), JSON.stringify(envelope(FINISHED)));
  let S; const sim = { ...realSim, createState: (saved) => (S = realSim.createState(saved)),
    step: (state, dt) => { if (state.trip?.left === 0) realSim.emote(state, 'ana', 'heart'); return realSim.step(state, dt); } };
  const room = await createRoom({ info: { id: ID, name: 'Sala', code: null }, dataDir, sim, now: Date.now, mono: () => performance.now(), fsp: fs, log: () => {} });
  room.join({ readyState: 1, bufferedAmount: 0, send: (text) => got.push(JSON.parse(text)), close() {} }, { id: 'ana', name: 'Ana', color: COLORS[0] });
  realSim.startTrip(S, 'ana', 'summer'); S.trip.left = 0.1;
  await until(() => got.some((m) => m.S.place === 'summer'), 'arrival');
  await room.shutdown();
  assert.equal(got.find((m) => m.S.place === 'summer').ev[0].e, 'arrive');
});

test('a damaged part of another place is logged, a healthy or missing one is not', async () => {
  for (const [places, lines] of [[undefined, 0], [{ summer: { wallet: 5 } }, 0], [{ summer: 7 }, 1], ['x', 1]]) {
    const dataDir = await tempDir(), said = [];
    await fs.writeFile(path.join(dataDir, 'save.json'), JSON.stringify(envelope({ ...FINISHED, places })));
    const room = await createRoom({ info: { id: ID, name: 'Sala', code: null }, dataDir, sim: realSim, now: Date.now, mono: () => performance.now(), fsp: fs, log: (kind, text) => said.push(text) });
    assert.equal(said.filter((text) => text.includes('outra estação')).length, lines, JSON.stringify(places));
    await room.shutdown();
  }
});

test('the public server lets a room at the beach go and loads it there again, also after a restart', async (t) => {
  const sim = quickSim(), dataDir = await tempDir();
  await writeRoom(dataDir, ID, { save: envelope(FINISHED), backup: envelope(FINISHED, Date.now() - 1000) });
  const { port, srv } = await startPublic(t, { sim, dataDir }), ana = await enter(port, 'player-ana', ID), { you } = ana.msg;
  sim.states[0].players[you].jobs = 2;
  ana.send({ t: 'travel', to: 'summer' }); await ana.until(isAt('summer'), 'arrival');
  Object.assign(sim.states[0], { wallet: 640, earned: 640 });
  ana.send({ t: 'buy', id: 'shoes', in: 'summer' }); await ana.until((m) => m.t === 'snap' && m.S.upgrades.shoes === 1 && m.S.place === 'summer', 'bought');
  await ana.leave();
  const wallet = 640 - summer.upgrades.shoes.costs[0];
  await until(async () => (await readJson(dataDir, 'rooms', ID, 'save.json')).state.places?.summer.wallet === wallet, 'saved'); await sleep(50);
  const back = await enter(port, 'player-ana', ID);
  assert.equal(sim.states.length, 2, 'it had been let go');
  assert.deepEqual([back.msg.S.place, back.msg.S.wallet, back.msg.S.upgrades, back.msg.S.players[you].jobs], ['summer', wallet, { shoes: 1 }, 2]);
  await within(srv.close(), 5000, 'close');
  const later = await startPublic(t, { sim: quickSim(), dataDir }), again = await enter(later.port, 'player-ana', ID);
  assert.deepEqual([again.msg.S.place, again.msg.S.wallet], ['summer', wallet]);
  again.send({ t: 'travel', to: 'spring' });
  const { S } = await again.until(isAt('spring'), 'back'); assert.deepEqual(S.upgrades, FINISHED.upgrades); assert.equal(all(S), 2345);
});

test('a damaged beach in the file of a room is no reason to refuse it, or its spring', async (t) => {
  const { port, dataDir } = await home(t, { state: { ...FINISHED, place: 'summer', places: { summer: 'x' } } }), ana = await comeIn(port);
  assert.deepEqual([ana.msg.S.place, ana.msg.S.wallet], ['summer', 0]);
  assert.deepEqual((await fs.readdir(dataDir)).filter((name) => name.includes('corrupt')), []);
  ana.send({ t: 'travel', to: 'spring' });
  assert.equal(all((await ana.until(isAt('spring'), 'back')).S), 2345);
});

// ---- Rooms from before autumn: their arrangement is drawn on the first journey there ------------
const BOTH = { ...FINISHED, layouts: { summer: '3.7' }, places: { summer: { wallet: 70, earned: 70, unlocked: Object.fromEntries(Object.keys(summer.unlocks).map((id) => [id, true])) } } };
const DRAWN = /^\d+\.\d+$/;
// Comes in like a page that is told only what changed, and puts it together again.
async function visit(port, room) {
  const c = await connect(port), id = 'player-ana';
  c.send({ t: 'join', v: PROTOCOL, id, name: NAME, color: COLORS[0], patches: true, ...(room && { room }) });
  c.msg = await c.until((m) => m.t === 'welcome', 'welcome');
  c.views = () => { let S = c.msg.S; return c.seen.filter((m) => m.t === 'snap').map((m) => ({ S: S = patched(S, m.D), ev: m.ev })); };
  c.go = async (to) => { c.send({ t: 'travel', to }); return until(() => c.views().find(({ S }) => S.place === to), `at ${to}`); };
  return c;
}
const servers = {
  'the first room at home': { room: null, dir: '.', start: (t, dataDir) => home(t, { dataDir }) },
  'another room at home': { room: 'abcd1234', dir: 'rooms/abcd1234', start: (t, dataDir) => home(t, { dataDir }) },
  'a public room': { room: ID, dir: `rooms/${ID}`, start: (t, dataDir) => startPublic(t, { sim: quickSim(), dataDir }) },
};
for (const [name, { room, dir, start }] of Object.entries(servers)) test(`${name} from before autumn draws once, and no save, crash or restart loses or changes it`, async (t) => {
  const dataDir = await tempDir(), file = (what) => path.join(dataDir, dir, what), saves = async () => (await Promise.all(['save.json', 'save.bak.json'].map(async (what) => await exists(file(what)) && (await readJson(file(what))).state))).filter(Boolean);
  await fs.mkdir(file('.'), { recursive: true });
  const info = room && JSON.stringify({ version: 1, id: room, name: 'Spring da Lua Cheia', code: null, madeAt: Date.now() - 1000, layouts: { summer: '3.7' } });
  if (room) await fs.writeFile(file('room.json'), info);
  const { layouts, ...older } = BOTH; await fs.writeFile(file('save.json'), JSON.stringify(envelope(room ? BOTH : older)));
  const known = room ? { summer: '3.7' } : {}, whole = async (label) => { for (const state of await saves()) assert.equal('autumn' in (state.places ?? {}), 'autumn' in (state.layouts ?? {}), `${label}: the layout and the progress there are saved together`); };

  // The server stops before the arrival is on the disk: nothing was there yet, and nothing is lost.
  const early = await fs.readFile(file('save.json'), 'utf8'); let srv = await start(t, dataDir), ana = await visit(srv.port, room); assert.deepEqual(ana.msg.S.layouts, known);
  const there = await ana.go('autumn'), { autumn: drawn } = there.S.layouts; assert.match(drawn, DRAWN); assert.ok(there.ev.some((e) => e.e === 'arrive'), 'with the first view of the farm'); assert.deepEqual(there.S.layouts, { ...known, autumn: drawn });
  assert.ok(ana.views().every(({ S }) => S.layouts.autumn === (S.place === 'autumn' ? drawn : undefined)));
  await until(async () => (await saves())[0].place === 'autumn', 'saved at once'); await whole('right after the arrival'); assert.equal((await saves())[0].layouts.autumn, drawn);
  const crashed = await tempDir(); await fs.cp(dataDir, crashed, { recursive: true }); // as a crash right now would leave it
  const other = await start(t, crashed); assert.equal((await visit(other.port, room)).msg.S.layouts.autumn, drawn); await within(other.srv.close(), 5000, 'close');
  await fs.rm(crashed, { recursive: true }); await fs.cp(dataDir, crashed, { recursive: true }); await fs.rm(path.join(crashed, dir, 'save.bak.json'), { force: true }); await fs.writeFile(path.join(crashed, dir, 'save.json'), early);
  const again = await start(t, crashed), leo = await visit(again.port, room); assert.deepEqual(leo.msg.S.layouts, known); assert.match((await leo.go('autumn')).S.layouts.autumn, DRAWN); await within(again.srv.close(), 5000, 'close');

  // Everybody leaves, in public the state is let go; somebody comes back, travels, and the server starts anew twice.
  await ana.leave(); await sleep(150); await whole('left');
  ana = await visit(srv.port, room); assert.deepEqual([ana.msg.S.place, ana.msg.S.layouts.autumn], ['autumn', drawn]); if (srv.sim.states && name.includes('public')) assert.equal(srv.sim.states.length, 2, 'it had been let go');
  assert.equal((await ana.go('spring')).S.layouts.autumn, drawn); await within(srv.srv.close(), 5000, 'close'); await whole('closed');
  for (const damaged of [false, true]) { // the second time only the backup is left
    if (damaged) await fs.writeFile(file('save.json'), '{');
    srv = await start(t, dataDir); ana = await visit(srv.port, room); assert.equal(ana.msg.S.layouts.autumn, drawn); assert.equal((await ana.go(ana.msg.S.place === 'autumn' ? 'spring' : 'autumn')).S.layouts.autumn, drawn);
    await within(srv.srv.close(), 5000, 'close'); await whole('restarted'); for (const state of await saves()) assert.equal(state.layouts.autumn, drawn);
  }
  if (room) assert.equal(await fs.readFile(file('room.json'), 'utf8'), info, 'room.json is written once');
});
