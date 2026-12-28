// The life of a room on the public server: its state comes when somebody joins and goes when all are gone and it is saved;
// expiry, removal and shutdown, also all at once.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import * as realSim from '../shared/sim.js';
import { createPublicRooms } from '../server/public-rooms.js';
import {
  ROOM, HOUR, DAY, sleep, within, until, gate, createSim, tempDir, readJson, exists, start, request, post, make, find, connect, join, enter,
  refusal, hookedFs, failure, refOf, writeRoom, saveOf, allFiles,
} from './public-helpers.js';

const ID = 'abcdefgh12345678';
const OTHER = 'zzzzzzzz00000000';
const saved = (dataDir, id) => readJson(dataDir, 'rooms', id, 'save.json').then((save) => save.state.wallet);
const removed = async (dataDir) => (await fs.readdir(path.join(dataDir, 'deleted')).catch(() => [])).map((name) => name.split('-')[0]).sort();

// ---------------------------------------------------------------------------
// State in memory
// ---------------------------------------------------------------------------

test('a room\'s state is let go after the last player, and loaded again it has its coins', async (t) => {
  const { port, dataDir, sim } = await start(t);
  const id = await make(port);
  assert.deepEqual(sim.loads, [], 'nobody plays: nothing in memory');
  const a = await enter(port, 'player-one', id);
  const b = await enter(port, 'player-two', id);
  assert.equal(await a.buy(), 90);
  await a.leave();
  assert.equal(await b.buy(), 80);
  await b.leave();
  await until(async () => await saved(dataDir, id) === 80, 'saved');
  await sleep(50);
  assert.equal(sim.loads.length, 1);
  // Only a state read from the disk can know about this.
  const file = path.join(dataDir, 'rooms', id, 'save.json');
  const save = await readJson(file);
  save.state.wallet += 5;
  await fs.writeFile(file, JSON.stringify(save));
  const again = await enter(port, 'player-one', id);
  assert.equal(again.msg.S.wallet, 85);
  assert.equal(sim.loads.length, 2);
});

test('the real game keeps its progress through letting go and a restart', async (t) => {
  const first = await start(t, { sim: realSim });
  await writeRoom(first.dataDir, ID, { save: { version: 1, savedAt: Date.now(), emptySince: null, state: { ...realSim.serialize(realSim.createState()), wallet: 500, earned: 500 } } });
  await first.srv.close();
  const { port, srv, dataDir } = await start(t, { sim: realSim, dataDir: first.dataDir });
  const a = await enter(port, 'player-one', ID);
  a.send({ t: 'buy', id: 'shoes' });
  const { S } = await a.until((m) => m.t === 'snap' && m.S.upgrades.shoes === 1);
  assert.ok(S.wallet < 500);
  await a.leave();
  await until(async () => await saved(dataDir, ID) === S.wallet, 'saved');
  assert.equal((await (await enter(port, 'player-one', ID)).msg).S.wallet, S.wallet);
  await srv.close();
  const later = await start(t, { sim: realSim, dataDir });
  assert.equal((await enter(later.port, 'player-one', ID)).msg.S.upgrades.shoes, 1);
});

test('two joins at once share one state', async (t) => {
  const dataDir = await tempDir();
  await writeRoom(dataDir, ID, { save: saveOf(70, Date.now()) });
  const { passed, open } = gate();
  let gated = false;
  const { port, sim } = await start(t, { dataDir, fs: hookedFs((name, file) => gated && name === 'readFile' && file.endsWith('save.json') && passed) });
  gated = true;
  const joins = ['player-one', 'player-two', 'player-three'].map((id) => enter(port, id, ID));
  await sleep(50);
  open();
  const clients = await Promise.all(joins);
  assert.equal(await clients[0].buy(), 60);
  assert.equal(await clients[1].buy(), 50);
  assert.equal(await clients[2].buy(), 40);
  assert.equal(sim.loads.length, 1);
});

test('a join while the room is being let go gets the state that is still there', async (t) => {
  const { passed, open } = gate();
  let gated = false;
  let writes = 0;
  const { port, dataDir, sim } = await start(t, { fs: hookedFs((name, file) => {
    if (gated && name === 'rename' && file.includes('save.json.tmp')) { writes += 1; return passed; }
  }) });
  const id = await make(port);
  const a = await enter(port, 'player-one', id);
  await until(() => saved(dataDir, id), 'the first save');
  assert.equal(await a.buy(), 90);
  gated = true;
  await a.leave();
  await until(() => writes, 'saving on the way out');
  const b = await enter(port, 'player-two', id);
  assert.equal(b.msg.S.wallet, 90);
  open();
  assert.equal(await b.buy(), 80, 'plays on in the same state');
  assert.equal(sim.loads.length, 1);
  await b.leave();
  await until(async () => await saved(dataDir, id) === 80, 'saved');
});

test('a state that cannot be saved stays, is tried again, and only then is let go', async (t) => {
  let full = false;
  const { port, dataDir, sim, logs } = await start(t, { retrySaveMs: 30, fs: hookedFs((name, file) => { if (full && name === 'writeFile') throw failure('ENOSPC', file); }) });
  const id = await make(port);
  const a = await enter(port, 'player-one', id);
  await until(() => saved(dataDir, id), 'the first save');
  full = true;
  assert.equal(await a.buy(), 90);
  await a.leave();
  await sleep(150);
  assert.equal(await saved(dataDir, id), 100);
  const b = await enter(port, 'player-one', id);
  assert.equal(b.msg.S.wallet, 90, 'the progress is still in memory');
  assert.equal(sim.loads.length, 1);
  await b.leave();
  await sleep(50);
  full = false;
  await until(async () => await saved(dataDir, id) === 90, 'a later try saves it');
  await sleep(50);
  assert.equal((await enter(port, 'player-one', id)).msg.S.wallet, 90);
  assert.equal(sim.loads.length, 2, 'and then it was let go');
  assert.ok(logs.some((line) => line.includes('ENOSPC')));
  assert.ok(logs.every((line) => !line.includes(id)), logs.join(' | '));
});

test('shutting down with a disk that stays full fails and says so', async (t) => {
  let full = false;
  const { port, srv } = await start(t, { fs: hookedFs((name, file) => { if (full && name === 'writeFile') throw failure('ENOSPC', file); }) });
  const a = await enter(port, 'player-one', await make(port));
  await a.buy();
  full = true;
  await assert.rejects(within(srv.close(), 5000, 'close'), /save failed/);
});

// ---------------------------------------------------------------------------
// Joining takes time
// ---------------------------------------------------------------------------

// A server with one or two rooms on disk whose saves load only when the test lets them.
async function slow(t, options = {}) {
  const dataDir = await tempDir();
  await writeRoom(dataDir, ID, { save: saveOf(70, Date.now()) });
  await writeRoom(dataDir, OTHER, { save: saveOf(30, Date.now()) });
  const gates = {};
  const reading = {};
  const server = await start(t, { ...options, dataDir, fs: hookedFs((name, file) => {
    const id = [ID, OTHER].find((room) => file.includes(room));
    if (name === 'readFile' && file.endsWith('save.json') && gates[id]) { reading[id] = true; return gates[id].passed; }
    return options.hook?.(name, file);
  }) });
  t.after(() => Object.values(gates).forEach(({ open }) => open()));
  return { ...server, hold(id) { gates[id] = gate(); reading[id] = false; return gates[id].open; }, loading: (id) => until(() => reading[id], 'loading') };
}

test('a socket that closes while its room loads leaves nothing behind', async (t) => {
  const { port, game, sim, hold, loading } = await slow(t);
  const open = hold(ID);
  const c = await connect(port);
  c.join('player-one', ID);
  await loading(ID);
  await c.leave();
  open();
  await until(() => sim.loads.length === 1, 'loaded');
  await sleep(50);
  assert.deepEqual([game.status().players, game.status().activeRooms, game.status().sockets], [0, 0, 0]);
  assert.equal((await enter(port, 'player-one', ID)).msg.S.wallet, 70);
  assert.equal(sim.loads.length, 2, 'the state nobody came for was let go');
});

test('messages while the room loads: pings are answered, a second join is refused, the rest is ignored', async (t) => {
  const { port, hold, loading } = await slow(t);
  const open = hold(ID);
  const c = await connect(port);
  c.join('player-one', ID);
  await loading(ID);
  c.send({ t: 'ping', n: 7 });
  await c.until((m) => m.t === 'pong' && m.n === 7);
  c.send({ t: 'buy', id: 'shoes' });
  c.send({ t: 'move', x: 1, z: 1, ry: 0, moving: true });
  c.join('player-two', OTHER);
  await c.until((m) => m.t === 'err' && m.code === 'bad');
  open();
  const { S } = await c.until((m) => m.t === 'welcome');
  assert.equal(S.wallet, 70);
  assert.equal(Object.keys(S.players).length, 1);
  assert.equal(c.seen.filter((m) => m.t === 'err').length, 1);
  assert.equal(c.seen.filter((m) => m.t === 'welcome').length, 1);
});

test('the same player twice while the room loads: one seat, the later socket has it', async (t) => {
  const { port, game, hold, loading } = await slow(t);
  const open = hold(ID);
  const first = await connect(port);
  first.join('player-one', ID);
  await loading(ID);
  const second = await connect(port);
  second.join('player-one', ID);
  await sleep(30);
  open();
  await second.until((m) => m.t === 'welcome');
  assert.equal(await within(first.closed, 3000, 'the first is closed'), 'replaced');
  assert.equal(game.status().players, 1);
  assert.equal(await second.buy(), 60);
});

test('a phone that asked for a second room stays there, however long the first one took', async (t) => {
  const { port, game, hold, loading } = await slow(t);
  const open = hold(ID);
  const slowOne = await connect(port);
  slowOne.join('player-one', ID);
  await loading(ID);
  const c = await enter(port, 'player-one', OTHER);
  open();
  assert.equal(await within(slowOne.closed, 3000, 'the older join gives way'), 'replaced');
  assert.equal(game.status().players, 1);
  assert.equal(await c.buy(), 20);
});

test('a room takes four, counted when they really get in', async (t) => {
  const { port, game, hold, loading } = await slow(t);
  const open = hold(ID);
  const clients = await Promise.all([1, 2, 3, 4, 5, 6].map(async (n) => { const c = await connect(port); c.join(`player-${n}00`, ID); return c; }));
  await loading(ID);
  await sleep(30);
  open();
  const answers = await Promise.all(clients.map((c) => c.until((m) => m.t === 'welcome' || m.t === 'err')));
  assert.deepEqual(answers.map((m) => m.code ?? 'in').sort(), ['full', 'full', 'in', 'in', 'in', 'in']);
  assert.equal(game.status().players, 4);
});

test('MAX_ONLINE: counted when they get in, and one\'s own seat counts as free', async (t) => {
  const { port, game, hold, loading } = await slow(t, { maxOnline: 2 });
  const open = hold(ID);
  const clients = await Promise.all([1, 2, 3].map(async (n) => { const c = await connect(port); c.join(`player-${n}00`, ID); return c; }));
  await loading(ID);
  await sleep(30);
  open();
  const answers = await Promise.all(clients.map((c) => c.until((m) => m.t === 'welcome' || m.t === 'err')));
  assert.deepEqual(answers.map((m) => m.code ?? 'in').sort(), ['crowded', 'in', 'in']);
  const inside = clients.findIndex((c, i) => answers[i].t === 'welcome');
  await within(clients[answers.findIndex((m) => m.code === 'crowded')].closed, 3000, 'crowded closes');
  const again = await enter(port, `player-${inside + 1}00`, ID); // the old socket is still open, as after a lost connection
  assert.equal(game.status().players, 2);
  await enter(port, `player-${inside + 1}00`, OTHER);
  assert.equal(await within(again.closed, 3000, 'replaced'), 'replaced');
  assert.equal(game.status().players, 2);
  assert.equal((await refusal(port, 'somebody-new', OTHER)).code, 'crowded');
  await clients.find((c, i) => i !== inside && answers[i].t === 'welcome').leave();
  await until(() => game.status().players === 1, 'left');
  await enter(port, 'somebody-new', OTHER);
});

// ---------------------------------------------------------------------------
// Damage
// ---------------------------------------------------------------------------

test('a room damaged beyond its backup refuses joins and is not touched; others play', async (t) => {
  const dataDir = await tempDir();
  await writeRoom(dataDir, ID, { save: '{"version":1,', backup: 'x' });
  await writeRoom(dataDir, OTHER, { save: '{"version":1,', backup: saveOf(55, Date.now()) });
  await fs.mkdir(path.join(dataDir, 'rooms', 'nothing-in-here0'), { recursive: true });
  const before = await allFiles(path.join(dataDir, 'rooms', ID));
  const { port, logs } = await start(t, { dataDir });
  for (let i = 0; i < 2; i++) assert.equal((await refusal(port, 'player-one', ID)).code, 'room');
  assert.deepEqual(await allFiles(path.join(dataDir, 'rooms', ID)), before);
  const c = await enter(port, 'player-one', OTHER);
  assert.equal(c.msg.S.wallet, 55, 'a good backup is enough');
  assert.ok(logs.some((line) => line.includes('estragado')), logs.join(' | '));
  assert.ok(logs.every((line) => !line.includes(ID) && !line.includes(OTHER)), logs.join(' | '));
});

test('a room that cannot be read just now is not touched and works again later', async (t) => {
  const dataDir = await tempDir();
  await writeRoom(dataDir, ID, { save: saveOf(55, Date.now()) });
  let broken = false;
  const { port, logs } = await start(t, { dataDir, fs: hookedFs((name, file) => { if (broken && name === 'readFile' && file.endsWith('save.json')) throw failure('EIO', file); }) });
  broken = true;
  assert.equal((await refusal(port, 'player-one', ID)).code, 'room');
  assert.deepEqual(Object.keys(await allFiles(path.join(dataDir, 'rooms', ID))).sort(), ['room.json', 'save.json']);
  assert.ok(logs.some((line) => line.includes('EIO')) && logs.every((line) => !line.includes(ID)), logs.join(' | '));
  broken = false;
  assert.equal((await enter(port, 'player-one', ID)).msg.S.wallet, 55);
});

test('without the list of rooms the server does not start: phones would forget their rooms', async (t) => {
  const dataDir = await tempDir();
  await writeRoom(dataDir, ID);
  await assert.rejects(start(t, { dataDir, fs: hookedFs((name, file) => { if (name === 'readdir') throw failure('EIO', file); }) }), { code: 'ROOMS_UNREADABLE' });
});

// ---------------------------------------------------------------------------
// Expiry
// ---------------------------------------------------------------------------

test('expiry: 30 days after the last play, 1 day when nobody ever played, never when the times cannot be read', async (t) => {
  const clock = { t: 1_800_000_000_000 };
  const dataDir = await tempDir();
  const played = (days) => ({ madeAt: clock.t - 90 * DAY, save: saveOf(50, clock.t - days * DAY) });
  await writeRoom(dataDir, 'playedlongago000', played(30));
  await writeRoom(dataDir, 'playedthismonth0', played(30 - 1 / 24));
  await writeRoom(dataDir, 'crashedlongago00', { madeAt: 1, save: saveOf(1, clock.t - 31 * DAY, null) });
  await writeRoom(dataDir, 'savedlaterthan00', { madeAt: 1, save: saveOf(1, clock.t - DAY, clock.t - 31 * DAY) });
  await writeRoom(dataDir, 'onlythebackup000', { madeAt: 1, backup: saveOf(1, clock.t - 5 * DAY) });
  await writeRoom(dataDir, 'neverplayed00000', { madeAt: clock.t - DAY });
  await writeRoom(dataDir, 'madeyesterday000', { madeAt: clock.t - DAY + HOUR });
  await writeRoom(dataDir, 'damagedsave00000', { save: '{"version":1' });
  await writeRoom(dataDir, 'nulledsave000000', { save: 'null' });
  await writeRoom(dataDir, 'timelesssave0000', { save: { version: 1, state: {} } });
  await writeRoom(dataDir, 'unreadablesave00', played(99));
  await writeRoom(dataDir, 'timelessroom0000', { madeAt: null });
  for (const [name, days] of [['gonelongago00000', 7], ['gonethisweek0000', 6.9]]) await fs.mkdir(path.join(dataDir, 'deleted', `${name}-${clock.t - days * DAY}`), { recursive: true });
  await fs.mkdir(path.join(dataDir, 'deleted', 'something else'));
  const { srv, port } = await start(t, { dataDir, now: () => clock.t, fs: hookedFs((name, file) => { if (name === 'readFile' && file.includes('unreadablesave00/save')) throw failure('EIO', file); }) });
  await srv.tidy();
  const gone = ['crashedlongago00', 'neverplayed00000', 'playedlongago000', 'savedlaterthan00'];
  assert.deepEqual(await removed(dataDir), [...gone, 'gonethisweek0000', 'something else'].sort());
  assert.deepEqual((await fs.readdir(path.join(dataDir, 'rooms'))).sort(), [
    'damagedsave00000', 'madeyesterday000', 'nulledsave000000', 'onlythebackup000', 'playedthismonth0', 'timelessroom0000', 'timelesssave0000', 'unreadablesave00',
  ]);
  assert.deepEqual(await find(port, ...gone), []);
  clock.t += HOUR;
  await srv.tidy();
  assert.deepEqual((await removed(dataDir)).filter((id) => id === 'madeyesterday000' || id === 'playedthismonth0').length, 2);
  clock.t += 6 * DAY + 23 * HOUR;
  await srv.tidy();
  assert.deepEqual(await removed(dataDir), ['something else', 'madeyesterday000', 'playedthismonth0'].sort(), 'erased after 7 days');
});

test('expiry runs by itself, never takes a room with players, and counts from when the last one left', async (t) => {
  const clock = { t: 1_800_000_000_000 };
  const { port, dataDir, game } = await start(t, { now: () => clock.t, tidyEveryMs: 20 });
  const [playing, empty] = [await make(port), await make(port)];
  const c = await enter(port, 'player-one', playing);
  clock.t += 40 * DAY;
  await until(async () => (await removed(dataDir)).length === 1, 'the empty one is removed');
  await sleep(60);
  assert.deepEqual((await find(port, playing, empty)).map(({ id, players }) => [id, players]), [[playing, 1]]);
  await c.leave();
  await until(() => game.status().players === 0, 'left');
  clock.t += 30 * DAY - 1;
  await sleep(60);
  assert.equal((await find(port, playing)).length, 1);
  clock.t += 1;
  await until(async () => (await find(port, playing)).length === 0, 'removed');
});

test('that somebody played, and when, survives a crash right after the join', async (t) => {
  const clock = { t: 1_800_000_000_000 };
  const dataDir = await tempDir();
  await writeRoom(dataDir, ID, { save: saveOf(70, clock.t - 29 * DAY) });
  const { port } = await start(t, { dataDir, now: () => clock.t });
  const fresh = await make(port);
  await enter(port, 'player-one', fresh);
  await enter(port, 'player-two', ID);
  await until(async () => (await readJson(dataDir, 'rooms', fresh, 'save.json')).savedAt && (await readJson(dataDir, 'rooms', ID, 'save.json')).savedAt === clock.t, 'saved at once');
  const copy = await tempDir(); // what the disk has when the computer dies now
  await fs.cp(dataDir, copy, { recursive: true });
  clock.t += 29 * DAY;
  const after = await start(t, { dataDir: copy, now: () => clock.t });
  await after.srv.tidy();
  assert.equal(after.game.status().rooms, 2);
  assert.equal(after.game.list()[0].lastPlayedAt, clock.t - 29 * DAY);
});

// What a crash at this moment would leave, started again.
async function afterCrash(t, dataDir, options) {
  const copy = await tempDir();
  await fs.cp(dataDir, copy, { recursive: true });
  return start(t, { dataDir: copy, ...options });
}
const LONG_AGO = 1_800_000_000_000;

test('expiry takes the newest of both files, and none when one is there but unusable', async (t) => {
  const now = LONG_AGO;
  const dataDir = await tempDir();
  const old = saveOf(1, now - 31 * DAY);
  const rooms = {
    wrongversion0000: { save: { ...old, version: 7 }, backup: saveOf(1, now - DAY) },
    wrongversionold0: { save: { ...old, version: 7 }, backup: old },
    damagedbackup000: { save: old, backup: '{' },
    timelessbackup00: { save: old, backup: { version: 1, state: {} } },
    statelesssave000: { save: { ...old, state: null } },
    newerbackup00000: { save: old, backup: saveOf(1, now - DAY) },
    enteredthencrash: { save: { ...old, playedAt: now - DAY } },
    bothareold000000: { save: old, backup: saveOf(1, now - 40 * DAY) },
  };
  for (const [id, files] of Object.entries(rooms)) await writeRoom(dataDir, id, files);
  const { srv, game } = await start(t, { dataDir, now: () => now });
  const known = Object.fromEntries(game.list().map(({ ref, lastPlayedAt }) => [ref, lastPlayedAt]));
  assert.equal(known[refOf('newerbackup00000')], now - DAY);
  assert.equal(known[refOf('enteredthencrash')], now - DAY);
  assert.equal(known[refOf('wrongversion0000')], null, 'unknown');
  await srv.tidy();
  assert.deepEqual(await removed(dataDir), ['bothareold000000']);
});

test('right before a room expires the disk is asked again', async (t) => {
  const clock = { t: LONG_AGO };
  const dataDir = await tempDir();
  const ids = ['unreadablenow000', 'infounreadable00', 'playedmeanwhile0', 'savesaregone0000', 'reallyforgotten0', 'neverplayed00000'];
  for (const id of ids.slice(0, 5)) await writeRoom(dataDir, id, { save: saveOf(1, clock.t) });
  await writeRoom(dataDir, ids[5], { madeAt: clock.t });
  let broken = false;
  const { srv, game } = await start(t, { dataDir, now: () => clock.t, fs: hookedFs((name, file) => {
    if (broken && name === 'readFile' && (file.includes('unreadablenow000/save') || file.includes('infounreadable00/room'))) throw failure('EIO', file);
  }) });
  await srv.tidy();
  clock.t += 31 * DAY;
  await writeRoom(dataDir, 'playedmeanwhile0', { save: saveOf(1, clock.t - DAY) });
  await fs.rm(path.join(dataDir, 'rooms', 'savesaregone0000', 'save.json'));
  broken = true;
  for (let i = 0; i < 2; i++) await srv.tidy();
  assert.deepEqual(await removed(dataDir), ['neverplayed00000', 'reallyforgotten0']);
  assert.equal(game.list().find(({ ref }) => ref === refOf('playedmeanwhile0')).lastPlayedAt, clock.t - DAY);
  broken = false;
  await srv.tidy();
  assert.deepEqual(await removed(dataDir), ['infounreadable00', 'neverplayed00000', 'reallyforgotten0', 'unreadablenow000'], 'on another occasion');
});

test('a room whose times could not be read at the start expires, or is played, once they can', async (t) => {
  const dataDir = await tempDir();
  await writeRoom(dataDir, ID, { save: saveOf(1, LONG_AGO - 31 * DAY) });
  await writeRoom(dataDir, OTHER, { madeAt: LONG_AGO });
  let broken = true;
  const { srv, port } = await start(t, { dataDir, now: () => LONG_AGO, fs: hookedFs((name, file) => { if (broken && name === 'readFile' && file.endsWith('save.json')) throw failure('EIO', file); }) });
  await srv.tidy();
  assert.deepEqual(await removed(dataDir), []);
  broken = false;
  assert.equal((await enter(port, 'player-one', OTHER)).msg.S.wallet, 100, 'nobody had played there yet');
  await srv.tidy();
  assert.deepEqual(await removed(dataDir), [ID]);
});

for (const what of ['is still on the way in', 'stays', 'has left again']) {
  test(`somebody who comes while a room is about to expire wins (and ${what})`, async (t) => {
    const clock = { t: LONG_AGO };
    const dataDir = await tempDir();
    await writeRoom(dataDir, ID, { save: saveOf(70, clock.t) });
    let held = null;
    let writing = null;
    const looking = gate();
    const { srv, port, game } = await start(t, { dataDir, now: () => clock.t, fs: {
      ...fs,
      async readFile(file, ...more) {
        const reading = fs.readFile(file, ...more);
        await reading.catch(() => {});
        if (held && file.endsWith('save.bak.json')) { // only the first look: it has read the old times and is slow to tell
          const { passed } = held;
          held = null;
          looking.open();
          await passed;
        }
        return reading;
      },
      async rename(...args) { await writing?.passed; return fs.rename(...args); },
    } });
    await srv.tidy();
    clock.t += 31 * DAY;
    const slowLook = held = gate();
    t.after(slowLook.open);
    const tidying = srv.tidy();
    await looking.passed;
    if (what === 'is still on the way in') {
      const markHeld = writing = gate();
      t.after(markHeld.open);
      const waiting = await connect(port);
      waiting.join('player-one', ID);
      await sleep(100);
      slowLook.open();
      await sleep(100);
      assert.deepEqual(waiting.seen, []);
      writing = null;
      markHeld.open();
      await waiting.until((m) => m.t === 'welcome');
      assert.deepEqual(await removed(dataDir), []);
      return;
    }
    const c = await enter(port, 'player-one', ID);
    assert.equal(await c.buy(), 60);
    if (what === 'has left again') {
      await c.leave();
      await until(async () => await saved(dataDir, ID) === 60, 'saved');
      await until(() => game.status().players === 0, 'left');
      await sleep(50);
    }
    slowLook.open();
    await tidying;
    assert.deepEqual(await removed(dataDir), []);
    assert.equal(game.list()[0].lastPlayedAt, clock.t);
    if (what === 'stays') assert.equal(await c.buy(), 50);
  });
}

// A room last played `days` ago (null: never) and a disk that can be held, broken, or fine when saves are written.
async function dusty(t, days, options = {}) {
  const dataDir = await tempDir();
  await writeRoom(dataDir, ID, days === null ? { madeAt: LONG_AGO - HOUR } : { save: saveOf(70, LONG_AGO - days * DAY) });
  const disk = { held: null, full: false, tries: 0 };
  const server = await start(t, { ...options, dataDir, now: () => LONG_AGO, fs: hookedFs((name, file) => {
    if (name !== 'rename' || !file.includes('save.json.tmp')) return undefined;
    disk.tries += 1;
    if (disk.full) throw failure('ENOSPC', file);
    return disk.held?.passed;
  }) });
  await server.srv.tidy();
  t.after(() => disk.held?.open());
  return { ...server, disk };
}

for (const days of [29, null]) {
  test(`the disk knows that a room is played before the first welcome (last played: ${days} days ago)`, async (t) => {
    const { port, dataDir, disk } = await dusty(t, days);
    disk.held = gate();
    const c = await connect(port);
    c.join('player-one', ID);
    await until(() => disk.tries, 'writing');
    await sleep(100);
    assert.deepEqual(c.seen, [], 'neither a welcome nor a snapshot before it');
    disk.held.open();
    await c.until((m) => m.t === 'welcome');
    assert.equal(c.seen[0].t, 'welcome');
    const later = await afterCrash(t, dataDir, { now: () => LONG_AGO + 29 * DAY });
    await later.srv.tidy();
    assert.equal(later.game.status().rooms, 1);
  });
}

test('a crash between that mark and the welcome costs no coins of the time away', async (t) => {
  const { port, dataDir, disk } = await dusty(t, 29, { sim: { ...createSim(), awayCoins: () => 7 } });
  disk.held = gate();
  const c = await connect(port);
  c.join('player-one', ID);
  await until(() => disk.tries, 'writing the mark');
  const { open } = disk.held;
  disk.held = gate();
  open(); // the mark gets through, the save with the player inside does not
  const { S, away } = await c.until((m) => m.t === 'welcome');
  assert.deepEqual([S.wallet, away], [77, 7]);
  const file = await readJson(dataDir, 'rooms', ID, 'save.json');
  assert.deepEqual([file.state.wallet, file.emptySince, file.playedAt], [70, LONG_AGO - 29 * DAY, LONG_AGO]);
  const later = await afterCrash(t, dataDir, { now: () => LONG_AGO + HOUR, sim: { ...createSim(), awayCoins: () => 7 } });
  assert.equal((await enter(later.port, 'player-one', ID)).msg.S.wallet, 77);
});

test('a room played within a day is entered at once', async (t) => {
  const { port, disk } = await dusty(t, 0.9);
  disk.held = gate();
  const began = performance.now();
  await enter(port, 'player-one', ID);
  await enter(port, 'player-two', ID);
  assert.ok(performance.now() - began < 1500);
});

test('a disk in trouble keeps nobody out: the save is tried again as usual', async (t) => {
  const failing = await dusty(t, 29, { retrySaveMs: 30 });
  failing.disk.full = true;
  const c = await enter(failing.port, 'player-one', ID);
  assert.equal(await c.buy(), 60);
  await c.leave();
  failing.disk.full = false;
  await until(async () => await saved(failing.dataDir, ID) === 60, 'saved');

  const hanging = await dusty(t, 29);
  hanging.disk.held = gate();
  const began = performance.now();
  const slowOne = await enter(hanging.port, 'player-one', ID);
  const took = performance.now() - began;
  assert.ok(took > 1900 && took < 2900, `${took} ms`);
  assert.equal(await slowOne.buy(), 60);
  hanging.disk.held.open();
  await slowOne.leave();
  await until(async () => await saved(hanging.dataDir, ID) === 60, 'saved');
});

test('five thousand rooms start within a few seconds, and there are never more', async (t) => {
  const dataDir = await tempDir();
  const now = Date.now();
  const ids = Array.from({ length: 5000 }, (_, i) => `room${String(i).padStart(12, '0')}`);
  for (let i = 0; i < ids.length; i += 100) {
    await Promise.all(ids.slice(i, i + 100).map((id, j) => writeRoom(dataDir, id, { madeAt: now, save: j % 2 ? saveOf(i + j, now - (i + j) * 1000) : undefined })));
  }
  const began = performance.now();
  const { port, game, sim } = await start(t, { dataDir });
  t.after(() => fs.rm(dataDir, { recursive: true, force: true }));
  assert.ok(performance.now() - began < 5000, `${performance.now() - began} ms`);
  assert.equal(game.status().rooms, 5000);
  assert.equal(sim.loads.length, 0);
  const list = game.list();
  assert.equal(list[0].lastPlayedAt, now - 1000);
  assert.equal(list.filter((room) => room.lastPlayedAt === null).length, 2500);
  const full = await post(port, '/api/rooms', { name: ROOM });
  assert.deepEqual([full.status, full.json], [409, { error: 'max' }]);
  assert.equal((await enter(port, 'player-one', ids[4999])).msg.S.wallet, 4999);
});

// ---------------------------------------------------------------------------
// Removal by the owner, and the end
// ---------------------------------------------------------------------------

test('removing a room with players: its progress goes along, they hear it, and it is gone', async (t) => {
  const { port, dataDir, game } = await start(t);
  const [id, other] = [await make(port), await make(port)];
  const a = await enter(port, 'player-one', id);
  const b = await enter(port, 'player-two', other);
  await a.buy();
  const target = refOf(id);
  assert.deepEqual(await game.remove(target), {});
  await a.until((m) => m.t === 'err' && m.code === 'room');
  await within(a.closed, 3000, 'disconnected');
  assert.equal(await b.buy(), 90, 'the others play on');
  assert.deepEqual([game.status().players, game.status().rooms], [1, 1]);
  const [folder] = await fs.readdir(path.join(dataDir, 'deleted'));
  assert.equal((await readJson(dataDir, 'deleted', folder, 'save.json')).state.wallet, 90);
  assert.equal(await exists(dataDir, 'rooms', id), false);
  assert.deepEqual(await game.remove(target), { error: 'room' });
  assert.equal((await refusal(port, 'player-one', id)).code, 'room');
  await sleep(50);
  assert.equal(await exists(dataDir, 'rooms', id), false, 'nothing brings the folder back');
});

test('a removal that fails disturbs nobody, and nobody who comes meanwhile', async (t) => {
  let blocked = null;
  const { port, game, dataDir } = await start(t, { fs: hookedFs(async (name, file) => {
    if (blocked && name === 'rename' && !file.includes('save.json')) { await blocked.passed; throw failure('EACCES', file); }
  }) });
  const id = await make(port);
  const a = await enter(port, 'player-one', id);
  await a.buy();
  blocked = gate();
  const removal = game.remove(game.list()[0].ref);
  await sleep(30);
  const b = await connect(port);
  b.join('player-two', id);
  await sleep(30);
  assert.deepEqual(b.seen, [], 'waits for what becomes of the room');
  assert.equal(await a.buy(), 80, 'who is inside plays on');
  await a.leave(); // now the room is empty, unsaved, and must not be written to
  await until(() => game.status().players === 0, 'left');
  blocked.open();
  assert.deepEqual(await removal, { error: 'save' });
  assert.equal((await b.until((m) => m.t === 'welcome')).S.wallet, 80);
  await b.leave();
  await until(async () => await saved(dataDir, id) === 80, 'and it is saved again');
});

test('a room whose last progress cannot be saved is not removed', async (t) => {
  let full = false;
  const { port, game } = await start(t, { fs: hookedFs((name, file) => { if (full && name === 'writeFile') throw failure('ENOSPC', file); }) });
  const id = await make(port);
  const a = await enter(port, 'player-one', id);
  full = true;
  assert.equal(await a.buy(), 90);
  assert.deepEqual(await game.remove(game.list()[0].ref), { error: 'save' });
  assert.equal(await a.buy(), 80);
  full = false;
});

test('removing a room while it loads: whoever waits hears that it is gone, and its folder does not come back', async (t) => {
  const { port, game, dataDir, hold, loading } = await slow(t);
  const open = hold(ID);
  const c = await connect(port);
  c.join('player-one', ID);
  await loading(ID);
  const removal = game.remove(refOf(ID));
  await sleep(30);
  open();
  assert.deepEqual(await removal, {});
  assert.equal((await c.until((m) => m.t === 'err')).code, 'room');
  await sleep(50);
  assert.equal(await exists(dataDir, 'rooms', ID), false);
  assert.equal(game.status().players, 0);
});
test('a folder on its way out is not made again by a load that began before', async (t) => {
  const dataDir = await tempDir();
  await writeRoom(dataDir, ID, { save: saveOf(70, Date.now()) });
  const held = gate();
  let loading = false;
  const { port, game } = await start(t, { dataDir, fs: hookedFs((name, file) => {
    if (name === 'mkdir' && file.endsWith(ID)) { loading = true; return held.passed; }
  }) });
  const c = await connect(port);
  c.join('player-one', ID);
  await until(() => loading, 'loading');
  const removal = game.remove(refOf(ID));
  await sleep(50);
  held.open();
  assert.deepEqual(await removal, {});
  assert.equal((await c.until((m) => m.t === 'err')).code, 'room');
  await sleep(50);
  assert.equal(await exists(dataDir, 'rooms', ID), false);
});

test('shutdown waits for a room being made and for one being loaded', async (t) => {
  const dataDir = await tempDir();
  await writeRoom(dataDir, ID, { save: 'damaged', backup: saveOf(70, Date.now()) });
  const [making, loading] = [gate(), gate()];
  t.after(() => { making.open(); loading.open(); });
  const held = [];
  const rooms = await createPublicRooms({
    dataDir, sim: createSim(), now: Date.now, mono: () => performance.now(), createLog: () => () => {}, maxRooms: 9, maxOnline: 9,
    fsp: hookedFs((name, file) => {
      if (name !== 'rename') return undefined;
      held.push(file);
      return (file.includes('making') ? making : loading).passed;
    }),
  });
  const made = rooms.make(ROOM);
  const joined = rooms.join({ room: ID }, { readyState: 1, close() {} }, { id: 'player-one', name: 'x', color: 'mint' });
  await until(() => held.length === 2, 'both under way');
  let done = null;
  const ending = rooms.shutdown().then((ok) => { done = ok; });
  await sleep(50);
  assert.equal(done, null);
  making.open();
  assert.ok((await made).id);
  await sleep(50);
  assert.equal(done, null, 'still loading');
  loading.open();
  await within(ending, 2000, 'shutdown');
  assert.equal(done, true);
  assert.equal(await joined, null);
  assert.ok((await fs.readdir(path.join(dataDir, 'rooms', ID))).some((name) => name.startsWith('save.corrupt-')));

  const other = await createPublicRooms({
    dataDir, sim: createSim(), now: Date.now, mono: () => performance.now(), createLog: () => () => {}, maxRooms: 9, maxOnline: 9,
    fsp: hookedFs((name, file) => (name === 'rename' && file.includes('making') ? sleep(100) : undefined)),
  });
  const late = other.make(ROOM);
  await other.shutdown();
  assert.equal((await fs.readdir(path.join(dataDir, 'rooms'))).length, 3, 'the making has ended when shutdown has');
  assert.ok((await late).id);
  assert.deepEqual(await other.make(ROOM), { error: 'save' });
});

test('shutting down in the middle of loads, makings, removals and saves ends with everything saved', async (t) => {
  let held = null;
  const { port, srv, game, dataDir, sim, hold, loading } = await slow(t, { hook: (name, file) => {
    if (held && ((name === 'rename' && !file.includes('save.json')) || (name === 'writeFile' && file.includes('save.json')))) return held.passed;
  } });
  const [playing, leaving, going] = [await make(port), await make(port), await make(port)];
  const a = await enter(port, 'player-one', playing);
  const b = await enter(port, 'player-two', leaving);
  const c = await enter(port, 'player-six', going);
  for (const client of [a, b, c]) await client.buy();
  const openLoad = hold(ID);
  const waiting = await connect(port);
  waiting.join('player-ten', ID);
  await loading(ID);
  held = gate();
  await b.leave();
  const making = post(port, '/api/rooms', { name: ROOM });
  const removal = game.remove(refOf(going));
  await sleep(50);
  let closed = false;
  const closing = srv.close().then(() => { closed = true; });
  await sleep(100);
  assert.equal(closed, false, 'waits for all of it');
  assert.deepEqual(await game.remove(game.list()[0].ref), { error: 'save' });
  openLoad();
  held.open();
  await within(closing, 5000, 'close');
  assert.deepEqual(await removal, {});
  const made = await making;
  assert.equal(made.status, 201);
  assert.deepEqual(waiting.seen, [], 'nobody starts playing after the last save');
  assert.equal(await saved(dataDir, playing), 90);
  assert.equal(await saved(dataDir, leaving), 90);
  assert.equal(await saved(dataDir, ID), 70);
  const [folder] = await fs.readdir(path.join(dataDir, 'deleted'));
  assert.equal((await readJson(dataDir, 'deleted', folder, 'save.json')).state.wallet, 90);
  assert.deepEqual((await fs.readdir(path.join(dataDir, 'rooms'))).sort(), [playing, leaving, made.json.id, ID, OTHER].sort());
  const loads = sim.loads.length;
  await sleep(50);
  assert.equal(sim.loads.length, loads);
});

test('many players coming, going, buying and being thrown out at random: every coin is accounted for', async (t) => {
  let trouble = 0.3; // how many writes of a save fail
  const { port, dataDir, srv, game } = await start(t, { retrySaveMs: 15, limits: { joins: { burst: 1e6, perSecond: 1 }, messages: { burst: 1e6, perSecond: 1 } },
    fs: hookedFs(async (name, file) => {
      await sleep(Math.random() * 4);
      if (name === 'writeFile' && file.includes('save.json') && Math.random() < trouble) throw failure('EIO', file);
    }) });
  const ids = [];
  while (ids.length < 3) {
    const res = await post(port, '/api/rooms', { name: ROOM });
    if (res.status === 201) ids.push(res.json.id);
  }
  const bought = Object.fromEntries(ids.map((id) => [id, 0]));
  await Promise.all(Array.from({ length: 8 }, async (_, n) => {
    for (let i = 0; i < 12; i++) {
      const id = ids[(n + i) % 3];
      const c = await connect(port);
      c.join(`player-${n}00`, id);
      if (Math.random() < 0.3) { await sleep(Math.random() * 5); c.ws.terminate(); continue; }
      const answer = await c.until((m) => m.t === 'welcome' || m.t === 'err');
      if (answer.t === 'welcome') {
        c.send({ t: 'buy', id: 'soil' });
        c.send({ t: 'ping', n: i });
        await c.until((m) => m.t === 'pong' && m.n === i);
        bought[id] += 1;
      }
      if (Math.random() < 0.5) c.ws.close(); else c.ws.terminate();
    }
  }));
  await until(() => game.status().players === 0, 'all gone');
  await until(async () => {
    for (const id of ids) if (await saved(dataDir, id).catch(() => 100) !== 100 - 10 * bought[id]) return false;
    return true;
  }, `all saved: ${JSON.stringify(bought)}`);
  trouble = 0; // three tries at the end fail together now and then, and close() rightly says so
  await srv.close();
});

test('requests about rooms only tell what they should', async (t) => {
  const { port, game } = await start(t);
  const id = await make(port);
  await enter(port, 'player-one', id);
  assert.deepEqual(await find(port, OTHER, id, id, '', 'first', '../rooms', 'constructor'), [{ id, name: ROOM, players: 1, places: 4, place: 'spring' }]);
  assert.equal((await request(port, 'GET', '/api/rooms')).status, 404);
  assert.ok(!JSON.stringify([game.list(), game.status()]).includes(id));
});
