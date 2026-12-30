// Rooms that begin at the beach (docs/SPEC.md, Places): the simulation, and both servers with messages, files and restarts.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import * as realSim from '../shared/sim.js';
import { COLORS, PLACES, PROTOCOL, TRIP_SECONDS, UNLOCKS } from '../shared/config.js';
import { createGameServer } from '../server/app.js';
import { DAY, ROOM, connect, enter, exists, find, hookedFs, join, make as makePublic, post, readJson, refOf, request, sleep, start, tempDir, until, within, writeRoom } from './public-helpers.js';

const { addPlayer, createState, serialize, startTrip, step, view } = realSim;
const dt = 1 / 24, { summer } = PLACES, json = (x) => JSON.parse(JSON.stringify(x));
const SPRING_DONE = Object.fromEntries(Object.keys(UNLOCKS).map((id) => [id, true]));
const add = (S, id = 'p1') => { addPlayer(S, { id, name: id, color: COLORS[0] }); return S.players[id]; };
function go(S, to) { assert.equal(startTrip(S, 'p1', to), true, `to ${to}`); for (let i = 0; i < (TRIP_SECONDS + 1) * 24 && S.place !== to; i++) step(S, dt); assert.equal(S.place, to); }
const ODD = [null, '', 'winter', 'Summer', 'summer ', '__proto__', 'constructor', 'toString', 7, 0, true, false, {}, [], ['summer'], { summer: 1 }];

// ---- The simulation -------------------------------------------------------------
test('a room may begin at the beach: spring is there too, fresh, and the way goes both ways with nothing finished', () => {
  const S = createState(undefined, 'summer'); add(S);
  assert.deepEqual([S.place, S.doneIn, view(S).open, S.wallet], ['summer', [], ['summer'], 0]);
  const save = json(serialize(S)), { open, place, places, ...top } = save;
  assert.deepEqual([open, place, Object.keys(places)], [['summer'], 'summer', ['summer']]);
  assert.deepEqual(top, json(serialize(createState())), 'the top is a whole spring nobody has touched');
  assert.deepEqual(json(serialize(createState(save))), save); assert.deepEqual(json(serialize(createState(save, 'summer'))), save);
  S.wallet = 40; S.earned = 40; go(S, 'spring'); assert.deepEqual([S.wallet, S.unlocked, view(S).open], [0, {}, ['summer']]);
  S.wallet = 7; S.earned = 7; const again = createState(json(serialize(S))); add(again); assert.deepEqual([again.place, again.wallet, again.open], ['spring', 7, ['summer']]);
  for (const T of [S, again]) { T._calm = 0; go(T, 'summer'); assert.equal(T.wallet, 40); assert.deepEqual(T.doneIn, []); }
});

test('finishing spring, or the beach first, works there as ever', () => {
  const S = createState(undefined, 'summer'), p = add(S);
  const finish = (id) => { const { cost, pad } = PLACES[S.place].unlocks[id]; for (const other of Object.keys(PLACES[S.place].unlocks)) if (other !== id) S.unlocked[other] = true; S.wallet = cost; Object.assign(p, pad); return step(S, 2.5).filter((e) => e.e === 'done').length; };
  assert.equal(finish('castle'), 1); assert.deepEqual(S.doneIn, ['summer']);
  Object.assign(p, summer.spawn); go(S, 'spring'); assert.equal(finish('statue'), 1);
  assert.deepEqual(view(S).doneIn, ['spring', 'summer']); assert.deepEqual(createState(json(serialize(S))).doneIn, ['spring', 'summer']);
});

test('in a room that began in spring nothing changes: no beach before the statue, and nothing new in its save', () => {
  const useless = ODD.filter((v) => !(Array.isArray(v) && v.length)); // a list with the beach in it is what the server itself writes
  for (const S of [createState(), createState(undefined, 'spring'), createState({}), ...[...useless, 'summer', { 0: 'summer', length: 1 }, ['spring', null, 7, {}, 'Summer', '', '__proto__', ['summer']]].map((open) => createState(json({ open: open ?? null, place: 'summer', places: { summer: { wallet: 5 } } })))]) {
    add(S); assert.deepEqual([S.place, view(S).open, startTrip(S, 'p1', 'summer')], ['spring', [], false]); assert.equal('open' in serialize(S), false);
  }
  const later = json({ unlocked: SPRING_DONE, open: ['winter', 'summer', 'winter'], places: { winter: { wallet: 3 } } }), S = createState(later);
  assert.deepEqual(view(S).open, ['summer']); assert.deepEqual(serialize(S).open, ['summer', 'winter'], 'what a later version opened stays open for it');
});

// ---- At home ----------------------------------------------------------------------
const LIST = '/api/rooms';
function quick(seconds = 0.2) { return { ...realSim, startTrip: (S, pid, to) => { const goes = realSim.startTrip(S, pid, to); if (goes) S.trip.left = seconds; return goes; } }; }
async function home(t, dataDir, logs = []) {
  dataDir ??= await tempDir();
  const srv = await createGameServer({ port: 0, host: '127.0.0.1', dataDir, sim: quick(), logger: (line) => logs.push(line) });
  t.after(() => within(srv.close(), 5000, 'close').catch(() => {}));
  return { srv, port: srv.port, dataDir, logs, close: () => within(srv.close(), 5000, 'close') };
}
async function comeIn(port, room, id = 'player-ana') {
  const c = await connect(port); c.send({ t: 'join', v: PROTOCOL, id, name: 'Ana', color: COLORS[0], room, place: 'summer', open: ['summer'] });
  c.msg = await c.until((m) => ['welcome', 'err'].includes(m.t), 'welcome'); assert.equal(c.msg.t, 'welcome', JSON.stringify(c.msg)); return c;
}
const travel = async (c, to) => { c.seen.length = 0; c.send({ t: 'travel', to }); return (await c.until((m) => m.t === 'snap' && m.S.place === to, `in ${to}`)).S; };
const places = async (port) => Object.fromEntries((await request(port, 'GET', LIST)).json.rooms.map(({ id, place }) => [id, place]));

test('home: a room made at the beach begins there, also after a restart nobody played before, and the list says where it is', async (t) => {
  const first = await home(t), res = await post(first.port, LIST, { name: 'Praia', code: null, place: 'summer' }), { id } = res.json;
  assert.equal(res.status, 201); assert.deepEqual((({ madeAt, layouts, ...rest }) => rest)(await readJson(first.dataDir, 'rooms', id, 'room.json')), { version: 1, id, name: 'Praia', code: null, place: 'summer' });
  const said = (await post(first.port, LIST, { name: 'Jardim', code: null, place: 'spring' })).json.id, silent = (await post(first.port, LIST, { name: 'Jardim', code: null })).json.id;
  for (const room of [said, silent]) assert.equal('place' in await readJson(first.dataDir, 'rooms', room, 'room.json'), false);
  const all = { first: 'spring', [id]: 'summer', [said]: 'spring', [silent]: 'spring' };
  assert.deepEqual(await places(first.port), all); await first.close();
  assert.equal(await exists(first.dataDir, 'rooms', id, 'save.json'), false, 'nobody has played');
  const second = await home(t, first.dataDir); assert.deepEqual(await places(second.port), all);
  const ana = await comeIn(second.port, id); assert.deepEqual([ana.msg.S.place, ana.msg.S.open, ana.msg.S.doneIn], ['summer', ['summer'], []]);
  assert.deepEqual([(await travel(ana, 'spring')).open, await places(second.port)], [['summer'], { ...all, [id]: 'spring' }]);
  await second.close();
  const third = await home(t, first.dataDir); assert.equal((await places(third.port))[id], 'spring');
  const back = await comeIn(third.port, id); assert.equal(back.msg.S.place, 'spring'); await travel(back, 'summer'); assert.equal((await places(third.port))[id], 'summer');
});

test('home: a damaged save falls back to the copy, and without one the room begins at the beach again', async (t) => {
  const dataDir = await tempDir(), good = { ...json(serialize(createState(undefined, 'summer'))) }; good.places.summer.wallet = good.places.summer.earned = 77;
  const write = async (id, files) => { const dir = path.join(dataDir, 'rooms', id); await fs.mkdir(dir, { recursive: true }); await fs.writeFile(path.join(dir, 'room.json'), JSON.stringify({ version: 1, id, name: id, code: null, madeAt: 1, place: 'summer' })); for (const f in files) await fs.writeFile(path.join(dir, f), files[f]); };
  const text = JSON.stringify({ version: 1, savedAt: Date.now(), emptySince: null, state: good }), { open, ...without } = good;
  await write('withcopy', { 'save.json': '{"vers', 'save.bak.json': text }); await write('nothing0', { 'save.json': 'x', 'save.bak.json': 'null' });
  // An older version forgets `open` when it saves; the room.json still knows.
  await write('oldsaved', { 'save.json': JSON.stringify({ version: 1, savedAt: 1, emptySince: 1, state: without }) });
  const { port } = await home(t, dataDir);
  for (const [id, wallet] of [['withcopy', 77], ['nothing0', 0], ['oldsaved', 77]]) { const c = await comeIn(port, id, `player-${id}`); assert.deepEqual([c.msg.S.place, c.msg.S.wallet, c.msg.S.open], ['summer', wallet, ['summer']], id); }
});

test('home: only the names of places are places, and no message opens the beach in a room that began in spring', async (t) => {
  const { port, dataDir } = await home(t);
  for (const place of ODD) { const res = await post(port, LIST, { name: 'Praia', code: null, place }); assert.deepEqual([res.status, res.json], [400, { error: 'bad' }], JSON.stringify(place)); }
  assert.equal((await post(port, LIST, '{"name":"Praia","code":null,"place":"__proto__"}')).status, 400);
  assert.equal(await exists(dataDir, 'rooms'), false);
  for (const room of ['first', (await post(port, LIST, { name: 'Jardim', code: null })).json.id]) {
    const c = await comeIn(port, room, `player-${room}`); assert.deepEqual([c.msg.S.place, c.msg.S.open], ['spring', []]);
    for (const more of [{}, { open: ['summer'] }, { place: 'summer' }, { in: 'summer' }]) c.send({ t: 'travel', to: 'summer', ...more });
    for (const m of [{ t: 'open', to: 'summer' }, { t: 'move', x: 0, z: -4, ry: 0, moving: false, open: ['summer'], place: 'summer' }]) c.send(m);
    await sleep(500); const { S } = c.seen.findLast((m) => m.t === 'snap'); assert.deepEqual([S.place, S.open, S.trip], ['spring', [], null]);
  }
});

test('home: a room whose room.json names a place of a later version, or nonsense, is still a room', async (t) => {
  const dataDir = await tempDir();
  for (const [i, place] of ['winter', 7, null, ['summer']].entries()) { const id = `strange${i}`, dir = path.join(dataDir, 'rooms', id); await fs.mkdir(dir, { recursive: true }); await fs.writeFile(path.join(dir, 'room.json'), JSON.stringify({ version: 1, id, name: id, code: null, madeAt: i, place })); }
  const { port } = await home(t, dataDir); assert.deepEqual(Object.values(await places(port)), Array(5).fill('spring'));
});

// ---- In public ------------------------------------------------------------------------
const makeAt = async (port, place, name = ROOM) => { const res = await post(port, LIST, { name, place }); assert.equal(res.status, 201, res.text); return res.json.id; };
const where = async (port, ...ids) => (await find(port, ...ids)).map(({ place }) => place);
const listed = (game, id) => game.list().find(({ ref }) => ref === refOf(id)).place;

test('public: a room made at the beach begins there, is let go and loaded again, and find and the owner know where it is', async (t) => {
  const first = await start(t, { sim: quick() }), id = await makeAt(first.port, 'summer'), other = await makePublic(first.port);
  assert.deepEqual([await where(first.port, id, other), listed(first.game, id), listed(first.game, other)], [['summer', 'spring'], 'summer', 'spring']);
  assert.equal((await readJson(first.dataDir, 'rooms', id, 'room.json')).place, 'summer');
  await within(first.srv.close(), 5000, 'close');
  const second = await start(t, { dataDir: first.dataDir, sim: quick() }); assert.deepEqual(await where(second.port, id, other), ['summer', 'spring'], 'never played');
  const ana = await enter(second.port, 'player-ana', id); assert.deepEqual([ana.msg.S.place, ana.msg.S.open], ['summer', ['summer']]);
  await travel(ana, 'spring'); assert.deepEqual([await where(second.port, id), listed(second.game, id)], [['spring'], 'spring'], 'while somebody plays');
  await ana.leave(); await until(async () => (await readJson(first.dataDir, 'rooms', id, 'save.json')).state.place === undefined && second.game.status().players === 0, 'let go'); await sleep(100);
  assert.deepEqual(await where(second.port, id), ['spring'], 'and after it was let go');
  const again = await enter(second.port, 'player-ana', id); assert.deepEqual([again.msg.S.place, again.msg.S.open], ['spring', ['summer']]); await travel(again, 'summer');
  await again.leave(); await until(() => second.game.status().players === 0, 'left'); await within(second.srv.close(), 5000, 'close');
  const third = await start(t, { dataDir: first.dataDir, sim: quick() }); assert.deepEqual([await where(third.port, id, other), listed(third.game, id)], [['summer', 'spring'], 'summer'], 'after a restart, with nobody there');
  const spring = await enter(third.port, 'player-leo', other); spring.send({ t: 'travel', to: 'summer', open: ['summer'] }); await sleep(400); assert.equal(spring.seen.findLast((m) => m.t === 'snap').S.place, 'spring'); assert.deepEqual(spring.msg.S.open, []);
});

test('public: odd places make nothing and count for no limit', async (t) => {
  const { port, dataDir } = await start(t, { limits: { roomsPerAddress: [{ count: 1, ms: DAY }] } });
  for (const place of ODD) { const res = await post(port, LIST, { name: ROOM, place }); assert.deepEqual([res.status, res.json], [400, { error: 'bad' }], JSON.stringify(place)); }
  assert.equal(await exists(dataDir, 'rooms'), false); await makeAt(port, 'summer');
  assert.equal((await post(port, LIST, { name: ROOM, place: 'summer' })).status, 429, 'the limits are those of any room');
});

test('public: where rooms are is read together with their times: no file more, no state built', async (t) => {
  const dataDir = await tempDir(), at = Date.now(), save = (state, savedAt = at) => ({ version: 1, savedAt, emptySince: savedAt, state }), reads = [];
  const put = async (id, place, files) => { const dir = await writeRoom(dataDir, id, { madeAt: at, ...files }); if (place) await fs.writeFile(path.join(dir, 'room.json'), JSON.stringify({ version: 1, id, name: ROOM, code: null, madeAt: at, place })); };
  const beach = { place: 'summer', open: ['summer'], places: { summer: {} } };
  await put('neverplayedbeach', 'summer', {}); await put('neverplayed00000', null, {});
  await put('attheirbeach0000', null, { save: save({ unlocked: SPRING_DONE, place: 'summer', places: { summer: {} } }), backup: save({}) });
  await put('begunbeachspring', 'summer', { save: save({ open: ['summer'] }), backup: save(beach) });
  await put('onlythecopy00000', 'summer', { backup: save({ open: ['summer'] }) });
  await put('damagedbutcopy00', 'summer', { save: 'x', backup: save(beach) });
  await put('begunbeachlost00', 'summer', { save: save({ place: 'nowhere', open: ['summer'] }) });
  await put('unreadableatonce', null, { save: save(beach) }); let failing = true;
  const { port, sim, srv } = await start(t, { dataDir, fs: hookedFs((name, file) => {
    if (failing && name === 'readFile' && file.includes('unreadableatonce/save')) throw Object.assign(new Error('EIO'), { code: 'EIO' });
    if (name === 'readFile') reads.push(path.relative(dataDir, file));
  }) });
  const ids = ['neverplayedbeach', 'neverplayed00000', 'attheirbeach0000', 'begunbeachspring', 'onlythecopy00000', 'damagedbutcopy00', 'begunbeachlost00', 'unreadableatonce'];
  assert.deepEqual(await where(port, ...ids), ['summer', 'spring', 'summer', 'spring', 'spring', 'summer', 'spring', 'spring']); assert.equal(sim.loads.length, 0);
  assert.equal(new Set(reads.filter((file) => file.startsWith('rooms/neverplayed00000'))).size, 3); assert.equal(reads.filter((file) => file === 'rooms/attheirbeach0000/save.json').length, 1);
  failing = false; await srv.tidy(); assert.deepEqual(await where(port, 'unreadableatonce'), ['summer'], 'once it can be read');
});

test('public: a beach nobody played goes after a day like any room; a damaged one with a copy goes on, without one it is not touched', async (t) => {
  const clock = { t: 1_800_000_000_000 }, dataDir = await tempDir(), good = json(serialize(createState(undefined, 'summer'))); good.places.summer.wallet = good.places.summer.earned = 55;
  for (const [id, save, backup] of [['damagedbutcopy00', 'x', { version: 1, savedAt: clock.t, emptySince: clock.t, state: good }], ['damaged000000000', 'x', 'x']]) { const dir = await writeRoom(dataDir, id, { madeAt: clock.t, save, backup }); await fs.writeFile(path.join(dir, 'room.json'), JSON.stringify({ version: 1, id, name: ROOM, code: null, madeAt: clock.t, place: 'summer' })); }
  const { port, srv } = await start(t, { dataDir, sim: quick(), now: () => clock.t }), id = await makeAt(port, 'summer');
  const c = await enter(port, 'player-ana', 'damagedbutcopy00'); assert.deepEqual([c.msg.S.place, c.msg.S.wallet], ['summer', 55]);
  assert.equal((await join(port, 'player-leo', 'damaged000000000')).msg.code, 'room'); assert.equal(await fs.readFile(path.join(dataDir, 'rooms', 'damaged000000000', 'save.json'), 'utf8'), 'x');
  clock.t += DAY - 1; await srv.tidy(); assert.deepEqual(await where(port, id), ['summer']); clock.t += 1; await srv.tidy(); assert.deepEqual(await where(port, id), []);
});
