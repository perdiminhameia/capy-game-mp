// Several rooms on one server: the registry, the HTTP API, codes, and that rooms never disturb each other.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { PROTOCOL, MAX_ROOMS, MAX_PLAYERS, FIRST_ROOM_NAME, ROOM_NAME_MAX } from '../shared/config.js';
import * as realSim from '../shared/sim.js';
import { createGameServer } from '../server/app.js';
import { createRooms } from '../server/rooms.js';
import { fsyncDir } from '../server/files.js';
import { WebSocket } from '../vendor/ws/wrapper.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (promise, ms, label) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms: ${label}`)), ms);
  promise.then(resolve, reject).finally(() => clearTimeout(timer));
});
const JSON_TYPE = { 'Content-Type': 'application/json' };
const LIST = '/api/rooms';
const ID_RE = /^[a-z0-9]{8}$/;
const CODE = '7351';

// A game small enough to follow: 100 coins, an upgrade costs 10, a minute away pays 7.
const fakeSim = {
  createState: (saved) => ({ wallet: 100, earned: 100, time: 0, upgrades: {}, ...structuredClone(saved ?? {}), players: {}, _ev: [] }),
  addPlayer(S, { id, name }) { S.players[id] = { id, name }; S._ev.push({ e: 'join', pid: id }); },
  removePlayer(S, id) { delete S.players[id]; S._ev.push({ e: 'leave', pid: id }); },
  movePlayer() {},
  buyUpgrade(S, id) { S.wallet -= 10; S._ev.push({ e: 'upgrade', id }); return true; },
  dropCarry() {},
  emote(S, pid, k) { S._ev.push({ e: 'emote', pid, k }); },
  step(S, dt) { S.time += dt; return S._ev.splice(0); },
  serialize: ({ wallet, earned, time, upgrades }) => ({ wallet, earned, time, upgrades }),
  view: ({ _ev, ...S }) => S,
  awayCoins: () => 7,
};

const tempDir = () => fs.mkdtemp(path.join(os.tmpdir(), 'capy-rooms-'));
const readJson = async (...parts) => JSON.parse(await fs.readFile(path.join(...parts), 'utf8'));
const exists = (...parts) => fs.access(path.join(...parts)).then(() => true, () => false);

async function start(t, options = {}) {
  const dataDir = options.dataDir ?? await tempDir();
  const logs = [];
  const srv = await createGameServer({
    port: 0, host: '127.0.0.1', sim: fakeSim, logger: (line) => logs.push(line), ...options, dataDir,
  });
  t.after(() => within(srv.close(), 5000, 'close').catch(() => {}));
  return { srv, port: srv.port, dataDir, logs };
}

function request(port, method, url, { body, headers = {}, localAddress } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: url, headers, localAddress }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString();
        let json = null;
        try { json = JSON.parse(text); } catch {}
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    req.end(body);
  });
}
const post = (port, url, body, more = {}) => request(port, 'POST', url, {
  body: typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body), headers: JSON_TYPE, ...more,
});
const list = async (port) => (await request(port, 'GET', LIST)).json.rooms;
const remove = (port, id, body = {}, more) => post(port, `${LIST}/${id}/delete`, body, more);
async function make(port, name = 'Room', code = null) {
  const res = await post(port, LIST, { name, code });
  assert.equal(res.status, 201, res.text);
  assert.match(res.json.id, ID_RE);
  return res.json.id;
}

// Opens a socket, sends a join and waits for the answer.
async function join(port, id, { room, code, localAddress } = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { localAddress });
  const seen = [];
  const client = { ws, seen, closed: new Promise((resolve) => ws.once('close', (n, reason) => resolve(String(reason)))) };
  ws.on('message', (data) => seen.push(JSON.parse(data)));
  await within(new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); }), 3000, 'open');
  client.send = (msg) => ws.send(JSON.stringify(msg));
  client.until = async (pred, label = 'message') => {
    for (let i = 0; i < 300; i++) {
      const found = seen.find(pred);
      if (found) return found;
      await sleep(10);
    }
    throw new Error(`never came: ${label}; ${JSON.stringify(seen.slice(-2))}`);
  };
  client.leave = async () => { ws.close(); await within(client.closed, 3000, 'socket close'); };
  client.send({ t: 'join', v: PROTOCOL, id, name: 'Ana', color: 'mint', room, code });
  client.msg = await client.until((m) => m.t === 'welcome' || m.t === 'err', 'welcome');
  return client;
}
async function refusal(port, id, options) {
  const c = await join(port, id, options);
  assert.equal(c.msg.t, 'err', JSON.stringify(c.msg));
  await within(c.closed, 3000, 'the server closes a refused socket');
  return c.msg;
}
async function until(check, label) {
  for (let i = 0; i < 300; i++) {
    try { const value = await check(); if (value) return value; } catch {}
    await sleep(10);
  }
  throw new Error(`never happened: ${label}`);
}
const upgraded = (m) => m.t === 'snap' && m.ev.some((e) => e.e === 'upgrade');

// The real file system, with `hook(name, args)` called before every operation, also those on open files.
function hookedFs(hook) {
  const wrapped = { ...fs };
  for (const name of ['mkdir', 'rename', 'readFile', 'unlink', 'copyFile', 'link']) {
    wrapped[name] = async (...args) => { await hook(name, args); return fs[name](...args); };
  }
  wrapped.open = async (...args) => {
    await hook('open', args);
    const handle = await fs.open(...args);
    for (const name of ['writeFile', 'sync']) {
      const original = handle[name].bind(handle);
      handle[name] = async (...more) => { await hook(name, args); return original(...more); };
    }
    return handle;
  };
  return wrapped;
}

const failure = (code) => Object.assign(new Error(`${code}: it failed`), { code });
const parent = (file) => path.basename(path.dirname(String(file)));

async function writeRoom(dataDir, id, more = {}, state = null) {
  const dir = path.join(dataDir, 'rooms', id);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'room.json'), JSON.stringify({ version: 1, id, name: id, code: null, madeAt: 1, ...more }));
  if (state) await fs.writeFile(path.join(dir, 'save.json'), JSON.stringify({ version: 1, savedAt: Date.now(), emptySince: null, state }));
  return dir;
}

// ---------------------------------------------------------------------------
// The first room and the list
// ---------------------------------------------------------------------------

test('an old save is the first room, stays where it was, and no rooms leave no trace in the folder', async (t) => {
  const dataDir = await tempDir();
  await fs.writeFile(path.join(dataDir, 'save.json'), JSON.stringify({
    version: 1, savedAt: Date.now(), emptySince: null, state: { wallet: 777, earned: 900, time: 42, upgrades: { shoes: 2 } },
  }));
  const { srv, port } = await start(t, { dataDir });
  assert.deepEqual((await request(port, 'GET', LIST)).json, {
    max: MAX_ROOMS,
    rooms: [{ id: 'first', name: FIRST_ROOM_NAME, locked: false, players: 0, places: MAX_PLAYERS, first: true, place: 'spring' }],
  });
  const c = await join(port, 'player-one');
  assert.equal(c.msg.S.wallet, 777);
  assert.deepEqual(c.msg.S.upgrades, { shoes: 2 });
  assert.deepEqual(c.msg.room, { id: 'first', name: FIRST_ROOM_NAME, code: null });
  assert.equal(c.msg.lan, null);
  const named = await join(port, 'player-two', { room: 'first', code: '0000' });
  assert.equal(named.msg.room.id, 'first', 'by its id too; a code nobody needs is ignored');
  assert.equal((await list(port))[0].players, 2);
  c.send({ t: 'buy', id: 'shoes' });
  await c.until(upgraded);
  await srv.close();
  assert.equal((await readJson(dataDir, 'save.json')).state.wallet, 767);
  assert.deepEqual((await fs.readdir(dataDir)).sort(), ['save.bak.json', 'save.json']);
});

test('the welcome carries the address for other phones; a failing lookup is just null', async (t) => {
  let lan = () => 'http://192.168.1.5:8377';
  const { port } = await start(t, { lan: () => lan() });
  assert.equal((await join(port, 'player-one')).msg.lan, 'http://192.168.1.5:8377');
  lan = () => { throw new Error('no network'); };
  assert.equal((await join(port, 'player-two')).msg.lan, null);
});

test('rooms are listed the first first, then by age, without codes', async (t) => {
  let time = 5000;
  const { port, dataDir } = await start(t, { now: () => time });
  const b = await make(port, '  Bamboo  ');
  time = 4000; // the computer's clock was set back
  const a = await make(port, 'Bamboo', CODE);
  const res = await request(port, 'GET', LIST);
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.ok(!res.text.includes(CODE), 'no code in the list');
  assert.deepEqual(res.json.rooms.map(({ id, name, locked, first }) => [id, name, locked, first]), [
    ['first', FIRST_ROOM_NAME, false, true], [a, 'Bamboo', true, false], [b, 'Bamboo', false, false],
  ]);
  const { layouts, ...written } = await readJson(dataDir, 'rooms', a, 'room.json'); assert.match(layouts.summer, /^\d+\.\d+$/);
  assert.deepEqual(written, { version: 1, id: a, name: 'Bamboo', code: CODE, madeAt: 4000 });
  assert.deepEqual(await fs.readdir(path.join(dataDir, 'rooms', a)), ['room.json'], 'no temporary file left');
});

// ---------------------------------------------------------------------------
// Rooms are independent
// ---------------------------------------------------------------------------

for (const [label, sim] of [['a small', fakeSim], ['the real', realSim]]) {
  test(`players, events and time stay in their room (${label} simulation)`, async (t) => {
    const { port } = await start(t, { sim });
    const id = await make(port);
    const one = await join(port, 'player-one');
    const two = await join(port, 'player-two', { room: id });
    assert.equal(two.msg.room.id, id);
    one.send({ t: 'emote', k: 'heart' });
    two.send({ t: 'emote', k: 'wave' });
    for (const [me, other, k] of [[one, two, 'heart'], [two, one, 'wave']]) {
      await me.until((m) => m.t === 'snap' && m.ev.some((e) => e.e === 'emote' && e.k === k), 'own emote');
      await sleep(200);
      for (const m of me.seen.filter((x) => x.S)) assert.deepEqual(Object.keys(m.S.players), [me.msg.you]);
      const pids = me.seen.flatMap((m) => m.ev ?? []).map((e) => e.pid).filter(Boolean);
      assert.ok(pids.includes(me.msg.you) && !pids.includes(other.msg.you), `events of one room only: ${pids}`);
    }
    // One room pauses alone.
    await two.leave();
    const paused = two.seen.at(-1).S.time;
    const before = one.seen.at(-1).S.time;
    await sleep(700);
    assert.ok(one.seen.at(-1).S.time > before + 0.4, 'the other room goes on');
    const back = await join(port, 'player-two', { room: id });
    assert.ok(back.msg.S.time < paused + 0.3, `paused while empty: ${paused} -> ${back.msg.S.time}`);
  });
}

test('coins, saves and away coins are each room\'s own, and a restart brings everything back', async (t) => {
  const dataDir = await tempDir();
  let time = 1_700_000_000_000;
  const first = await start(t, { dataDir, now: () => time });
  const open = await make(first.port, 'Open');
  time += 1;
  const locked = await make(first.port, 'Ours', CODE);
  const c = await join(first.port, 'player-one', { room: locked, code: CODE });
  assert.deepEqual(c.msg.room, { id: locked, name: 'Ours', code: CODE });
  c.send({ t: 'buy', id: 'shoes' });
  await c.until(upgraded);
  await until(async () => (await readJson(dataDir, 'rooms', locked, 'save.json')).state.wallet === 90, 'its own save');
  assert.equal(await exists(dataDir, 'save.json'), false, 'nothing happened in the first room');
  assert.equal(await exists(dataDir, 'rooms', open, 'save.json'), false);
  await c.leave();
  await until(async () => (await readJson(dataDir, 'rooms', locked, 'save.json')).emptySince === time, 'the leaving');
  assert.ok(await exists(dataDir, 'rooms', locked, 'save.bak.json'));
  await first.srv.close();

  time += 3600_000;
  const second = await start(t, { dataDir, now: () => time });
  assert.deepEqual((await list(second.port)).map((r) => [r.id, r.name, r.locked]),
    [['first', FIRST_ROOM_NAME, false], [open, 'Open', false], [locked, 'Ours', true]]);
  const visit = await join(second.port, 'player-two', { room: open });
  assert.deepEqual([visit.msg.S.wallet, visit.msg.away], [100, 0], 'nobody was ever here: no away coins');
  assert.equal((await refusal(second.port, 'player-one', { room: locked, code: '0000' })).code, 'code');
  const back = await join(second.port, 'player-one', { room: locked, code: CODE });
  assert.deepEqual([back.msg.S.wallet, back.msg.away], [97, 7]);
});

test('the same player joining another room leaves the old one; a refused join does not', async (t) => {
  const { port, dataDir } = await start(t);
  const id = await make(port, 'Ours', CODE);
  const old = await join(port, 'player-one');
  await refusal(port, 'player-one', { room: id, code: '0000' });
  await refusal(port, 'player-one', { room: 'nowhere1' });
  await sleep(50);
  assert.equal(old.ws.readyState, WebSocket.OPEN, 'still playing after refused tries elsewhere');
  const stayer = await join(port, 'player-two');
  const moved = await join(port, 'player-one', { room: id, code: CODE });
  assert.equal(moved.msg.t, 'welcome');
  assert.equal(await within(old.closed, 3000, 'old socket closed'), 'replaced');
  assert.deepEqual((await list(port)).map((r) => r.players), [1, 1]);
  await stayer.until((m) => m.t === 'snap' && m.ev.some((e) => e.e === 'leave' && e.pid === 'player-one'), 'the leaving is seen');
  await stayer.leave();
  await until(async () => (await readJson(dataDir, 'save.json')).emptySince !== null, 'the first room is empty');
  // Alone in a room, moving on empties and saves it.
  await join(port, 'player-one');
  await until(async () => (await readJson(dataDir, 'rooms', id, 'save.json')).emptySince !== null, 'left behind and saved');
  assert.deepEqual((await list(port)).map((r) => r.players), [1, 0]);
});

test('a room takes 4 players whatever happens in the others, and an unknown one nobody', async (t) => {
  const { port } = await start(t);
  const id = await make(port);
  for (let i = 0; i < MAX_PLAYERS; i++) await join(port, `player-a${i}`, { room: id });
  assert.deepEqual(await refusal(port, 'player-late', { room: id }), { t: 'err', code: 'full' });
  assert.equal((await join(port, 'player-late')).msg.t, 'welcome');
  for (const room of ['nowhere1', '../rooms', '__proto__', '', 5, {}, [id]]) {
    assert.deepEqual(await refusal(port, 'player-lost', { room }), { t: 'err', code: 'room' }, JSON.stringify(room));
  }
});

// ---------------------------------------------------------------------------
// Making rooms
// ---------------------------------------------------------------------------

test('never more than five rooms, also with many requests at once', async (t) => {
  const { port, dataDir, srv } = await start(t);
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => post(port, LIST, { name: `R${i}`, code: null })));
  assert.equal(results.filter((r) => r.status === 201).length, MAX_ROOMS - 1);
  for (const r of results.filter((x) => x.status !== 201)) assert.deepEqual([r.status, r.json], [409, { error: 'max' }]);
  assert.equal((await list(port)).length, MAX_ROOMS);
  assert.equal((await fs.readdir(path.join(dataDir, 'rooms'))).length, MAX_ROOMS - 1);
  // A place is free again after deleting, once.
  assert.equal((await remove(port, results.find((r) => r.json.id).json.id)).status, 200);
  const again = await Promise.all([1, 2, 3].map(() => post(port, LIST, { name: 'New', code: null })));
  assert.deepEqual(again.map((r) => r.status).sort(), [201, 409, 409]);
  await srv.close();
  // More on disk than allowed (put there by hand): the oldest are taken, the others left alone.
  await writeRoom(dataDir, 'zzzzzzzz', { madeAt: 1 });
  const next = await start(t, { dataDir });
  const ids = (await list(next.port)).map((r) => r.id);
  assert.equal(ids.length, MAX_ROOMS);
  assert.equal(ids[1], 'zzzzzzzz');
  assert.equal((await fs.readdir(path.join(dataDir, 'rooms'))).length, MAX_ROOMS);
  assert.ok(next.logs.some((l) => l.includes('já existem 5 salas')), next.logs.join(' | '));
});

test('a failed write leaves no half room, whichever step fails', async (t) => {
  const dataDir = await tempDir();
  let failing = null;
  const hooked = hookedFs((name, [file]) => {
    if (name === failing && file.startsWith(path.join(dataDir, 'making') + path.sep)) throw new Error(`no ${name}`);
  });
  const { port, logs, srv } = await start(t, { dataDir, fs: hooked });
  for (const step of ['mkdir', 'open', 'writeFile', 'sync', 'rename']) {
    failing = step;
    const res = await post(port, LIST, { name: 'Half', code: CODE });
    assert.deepEqual([res.status, res.json], [500, { error: 'save' }], step);
    assert.equal((await list(port)).length, 1, step);
    for (const folder of ['rooms', 'making']) assert.deepEqual(await fs.readdir(path.join(dataDir, folder)), [], step);
    assert.ok(logs.at(-1).includes(`no ${step}`), logs.at(-1));
  }
  failing = null;
  for (let i = 1; i < MAX_ROOMS; i++) await make(port); // the failures took no places
  await srv.close();
  assert.equal((await list((await start(t, { dataDir })).port)).length, MAX_ROOMS);
});

test('a room exists for nobody before its folder is safely in place', async (t) => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  t.after(() => release()); // also when an assertion fails, or closing would wait for ever
  let id = null;
  const hooked = hookedFs(async (name, [from]) => {
    if (name === 'rename' && parent(from) === 'making') { id = path.basename(from); await gate; }
  });
  const { port, dataDir } = await start(t, { fs: hooked });
  const making = post(port, LIST, { name: 'Slow', code: null });
  await until(() => id, 'the writing');
  assert.equal((await list(port)).length, 1);
  assert.equal((await refusal(port, 'player-one', { room: id })).code, 'room');
  assert.equal(await exists(dataDir, 'rooms', id), false, 'a crash now leaves nothing among the rooms');
  release();
  assert.deepEqual((await making).json, { id });
  assert.deepEqual(await readJson(dataDir, 'rooms', id, 'room.json').then((r) => r.id), id);
  assert.equal((await join(port, 'player-one', { room: id })).msg.t, 'welcome');
});

// ---------------------------------------------------------------------------
// Deleting rooms
// ---------------------------------------------------------------------------

test('deleting: only empty rooms, never the first, with the code; the folder is moved, not erased', async (t) => {
  const { port, dataDir, srv } = await start(t, { now: () => 123456 });
  const id = await make(port, 'Ours', CODE);
  assert.deepEqual([(await remove(port, 'first')).status, (await remove(port, 'first')).json], [403, { error: 'first' }]);
  assert.deepEqual([(await remove(port, 'nowhere1')).status, (await remove(port, 'nowhere1')).json], [404, { error: 'room' }]);
  const c = await join(port, 'player-one', { room: id, code: CODE });
  c.send({ t: 'buy', id: 'shoes' });
  await c.until(upgraded);
  for (const [body, status, error] of [[{}, 403, 'code'], [{ code: '0000' }, 403, 'code'], [{ code: CODE }, 409, 'busy']]) {
    const res = await remove(port, id, body);
    assert.deepEqual([res.status, res.json], [status, { error }]);
  }
  await c.leave();
  const res = await until(async () => { const r = await remove(port, id, { code: CODE }); return r.status !== 409 && r; }, 'empty');
  assert.deepEqual([res.status, res.json], [200, {}]);
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.equal((await list(port)).length, 1);
  assert.equal((await remove(port, id, { code: CODE })).status, 404);
  assert.equal((await refusal(port, 'player-one', { room: id, code: CODE })).code, 'room');
  assert.deepEqual(await fs.readdir(path.join(dataDir, 'rooms')), []);
  assert.deepEqual(await fs.readdir(path.join(dataDir, 'deleted')), [`${id}-123456`]);
  assert.equal((await readJson(dataDir, 'deleted', `${id}-123456`, 'save.json')).state.wallet, 90, 'with its last progress');
  assert.equal((await readJson(dataDir, 'deleted', `${id}-123456`, 'room.json')).name, 'Ours');
  await srv.close();
  assert.deepEqual(await fs.readdir(path.join(dataDir, 'rooms')), [], 'closing does not bring it back');
  assert.equal((await list((await start(t, { dataDir })).port)).length, 1);
});

test('deleting waits for a save in flight, which can neither be lost nor bring the folder back', async (t) => {
  let slow = false;
  let renamedWhileWriting = false;
  let writing = 0;
  const hooked = hookedFs(async (name, [file]) => {
    if (name === 'sync' && slow && file.includes('save.json.tmp-')) { writing++; await sleep(250); writing--; }
    if (name === 'rename' && writing && parent(file) === 'rooms') renamedWhileWriting = true;
  });
  const { port, dataDir } = await start(t, { fs: hooked });
  const id = await make(port);
  const c = await join(port, 'player-one', { room: id });
  slow = true;
  c.send({ t: 'buy', id: 'shoes' });
  await until(() => writing, 'a save in flight');
  await c.leave();
  await until(async () => (await list(port))[1].players === 0, 'empty');
  assert.ok(writing, 'still writing');
  const deleting = remove(port, id);
  await sleep(50);
  // Meanwhile it is gone for everybody, but still takes its place.
  assert.equal((await list(port)).length, 1);
  assert.equal((await refusal(port, 'player-one', { room: id })).code, 'room');
  assert.equal((await remove(port, id)).status, 404);
  const made = await Promise.all(Array.from({ length: MAX_ROOMS }, () => post(port, LIST, { name: 'More', code: null })));
  assert.equal(made.filter((r) => r.status === 201).length, MAX_ROOMS - 2);
  assert.equal((await deleting).status, 200);
  assert.equal(renamedWhileWriting, false);
  await sleep(400);
  assert.equal(await exists(dataDir, 'rooms', id), false, 'not made again');
  const [folder] = await fs.readdir(path.join(dataDir, 'deleted'));
  assert.equal((await readJson(dataDir, 'deleted', folder, 'save.json')).state.wallet, 90);
  assert.deepEqual((await fs.readdir(path.join(dataDir, 'deleted', folder))).filter((f) => f.includes('.tmp-')), []);
});

test('deleting and joining at the same moment: one of them wins, never both', async (t) => {
  const { port, dataDir } = await start(t);
  const outcomes = new Set();
  for (let round = 0; round < 30; round++) {
    const id = await make(port);
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    await new Promise((resolve) => ws.once('open', resolve));
    const answered = new Promise((resolve) => ws.once('message', (data) => resolve(JSON.parse(data))));
    const tryJoin = () => ws.send(JSON.stringify({ t: 'join', v: PROTOCOL, id: 'player-one', name: 'Ana', color: 'mint', room: id }));
    if (round % 3 === 0) tryJoin();
    const deleting = remove(port, id);
    if (round % 3 === 1) tryJoin();
    if (round % 3 === 2) { await sleep(round % 4); tryJoin(); }
    const [msg, res] = await Promise.all([answered, deleting]);
    if (msg.t === 'welcome') {
      assert.deepEqual([res.status, res.json], [409, { error: 'busy' }]);
      assert.ok(await exists(dataDir, 'rooms', id, 'room.json'));
      ws.close();
      await until(async () => (await remove(port, id)).status === 200, 'deleted afterwards');
    } else {
      assert.equal(msg.code, 'room');
      assert.equal(res.status, 200);
    }
    assert.equal(await exists(dataDir, 'rooms', id), false);
    outcomes.add(msg.t);
    ws.terminate();
  }
  assert.equal(outcomes.size, 2, 'both orders were tried');
});

test('a folder that cannot be moved leaves the room as it was, playable and saved', async (t) => {
  const hooked = hookedFs((name, [, to]) => {
    if (name === 'rename' && String(to).includes('deleted')) throw new Error('no moving');
  });
  const { port, dataDir, srv } = await start(t, { fs: hooked });
  const id = await make(port);
  const res = await remove(port, id);
  assert.deepEqual([res.status, res.json], [500, { error: 'save' }]);
  assert.equal((await list(port)).length, 2);
  const c = await join(port, 'player-one', { room: id });
  c.send({ t: 'buy', id: 'shoes' });
  await until(async () => (await readJson(dataDir, 'rooms', id, 'save.json')).state.wallet === 90, 'saving goes on');
  await c.leave();
  await srv.close();
  assert.equal((await readJson(dataDir, 'rooms', id, 'save.json')).state.wallet, 90);
});

test('a room whose last save fails is not deleted, and loses nothing', async (t) => {
  let full = false;
  let failed = 0;
  const hooked = hookedFs(async (name, [file]) => {
    if (!full || name !== 'writeFile' || !file.includes('save.json')) return;
    await sleep(50);
    failed++;
    throw failure('ENOSPC');
  });
  const { port, dataDir, srv, logs } = await start(t, { fs: hooked });
  const id = await make(port);
  const play = async (item, wallet) => {
    const c = await join(port, 'player-one', { room: id });
    c.send({ t: 'buy', id: item });
    await c.until((m) => m.S?.wallet === wallet, `${wallet} coins`);
    await c.leave();
    await until(async () => (await list(port))[1].players === 0, 'empty');
  };
  await play('shoes', 90);
  await until(async () => (await readJson(dataDir, 'rooms', id, 'save.json')).emptySince !== null, 'saved');
  full = true;
  await play('soil', 80);
  for (let i = 0; i < 2; i++) {
    const res = await remove(port, id);
    assert.deepEqual([res.status, res.json], [500, { error: 'save' }]);
  }
  assert.ok(logs.some((l) => l.includes(id) && l.includes('não apaguei')), logs.join(' | '));
  assert.equal(await exists(dataDir, 'deleted'), false);
  assert.equal((await readJson(dataDir, 'rooms', id, 'save.json')).state.wallet, 90, 'the last good save is still there');
  await play('basket', 70); // still there, with the newest coins, and playable
  // Closing the server in the middle of such a delete still saves what could not be saved before.
  const before = failed;
  const deleting = remove(port, id);
  await until(() => failed > before, 'the failing save');
  full = false;
  await srv.close();
  await deleting.catch(() => {});
  const next = await start(t, { dataDir });
  if ((await list(next.port)).length === 2) { // it was refused: everything is on disk
    assert.equal((await readJson(dataDir, 'rooms', id, 'save.json')).state.wallet, 70);
    assert.equal((await remove(next.port, id)).status, 200);
  }
  const [folder] = await fs.readdir(path.join(dataDir, 'deleted'));
  assert.equal((await readJson(dataDir, 'deleted', folder, 'save.json')).state.wallet, 70, 'deleted with its newest progress');
});

test('closing the server waits for rooms being made and deleted', async (t) => {
  const hooked = hookedFs(async (name, [from]) => {
    if (name === 'rename' && parent(from) === 'making') await sleep(400); // so that waiting for the delete is not enough
    if (name === 'rename' && parent(from) === 'rooms') await sleep(100);
  });
  const { port, dataDir, srv } = await start(t, { fs: hooked });
  const gone = await make(port, 'Gone');
  const pending = [remove(port, gone), post(port, LIST, { name: 'Late', code: null })].map((p) => p.catch(() => null));
  await until(async () => (await fs.readdir(path.join(dataDir, 'making'))).length === 1, 'both under way');
  await srv.close();
  const left = await fs.readdir(path.join(dataDir, 'rooms'));
  assert.equal(left.length, 1);
  assert.equal((await readJson(dataDir, 'rooms', left[0], 'room.json')).name, 'Late');
  assert.equal((await fs.readdir(path.join(dataDir, 'deleted'))).length, 1);
  await Promise.all(pending);
});

test('close() waits until a making or deleting is on disk to the end, and both get their answers', async (t) => {
  let slow = false;
  let syncing = 0;
  const synced = [];
  const hooked = hookedFs(async (name, [dir]) => {
    if (!slow || name !== 'sync' || !['rooms', 'deleted'].includes(path.basename(dir))) return;
    syncing++;
    await sleep(synced.length ? 50 : 1300); // longer than close() waits for answers alone
    syncing--;
    synced.push(path.basename(dir));
  });
  for (const change of ['delete', 'make']) {
    slow = false;
    synced.length = 0;
    const { port, dataDir, srv } = await start(t, { fs: hooked });
    const id = await make(port, 'Old');
    slow = true;
    const answer = change === 'delete' ? remove(port, id) : post(port, LIST, { name: 'New', code: null });
    answer.catch(() => {}); // looked at below
    await until(() => syncing, 'the syncing after the rename');
    if (change === 'delete') assert.equal(await exists(dataDir, 'rooms', id), false, 'moved already');
    await srv.close();
    assert.equal(syncing, 0, `${change}: nothing goes on after close()`);
    assert.deepEqual(synced, change === 'delete' ? ['deleted', 'rooms'] : ['rooms'], change);
    assert.equal((await answer).status, change === 'delete' ? 200 : 201, change);
  }
});

test('half made rooms of a crash are cleared away at the start; the first room\'s refusal comes before that', async (t) => {
  const dataDir = await tempDir();
  await writeRoom(dataDir, 'goodroom');
  const half = path.join(dataDir, 'making', 'halfroom');
  await fs.mkdir(half, { recursive: true });
  await fs.writeFile(path.join(half, 'room.json'), JSON.stringify({ version: 1, id: 'halfroom', name: 'Half', code: null, madeAt: 1 }));
  await fs.mkdir(path.join(dataDir, 'making', 'emptyone'));
  await fs.mkdir(path.join(dataDir, 'save.json')); // cannot be read
  await assert.rejects(start(t, { dataDir }), { code: 'SAVE_UNREADABLE' });
  assert.ok(await exists(half, 'room.json'));
  await fs.rmdir(path.join(dataDir, 'save.json'));
  const { port, logs } = await start(t, { dataDir });
  assert.deepEqual((await list(port)).map((r) => r.id), ['first', 'goodroom']);
  assert.deepEqual(await fs.readdir(dataDir), ['rooms']);
  assert.ok(!logs.some((l) => l.includes('incomplet')), logs.join(' | '));
  await make(port);
  assert.deepEqual(await fs.readdir(path.join(dataDir, 'making')), []);
});

test('a folder already in rooms/ is never replaced, not even an empty one', async (t) => {
  const taken = [];
  const hooked = hookedFs(async (name, [file]) => { // the first two ids turn out to be taken, at the last moment
    if (name !== 'writeFile' || !file.endsWith('room.json') || taken.length === 2) return;
    taken.push(parent(file));
    await fs.mkdir(path.join(path.dirname(path.dirname(path.dirname(file))), 'rooms', parent(file)));
  });
  const { port, dataDir } = await start(t, { fs: hooked });
  const id = await make(port);
  assert.equal(taken.length, 2);
  assert.ok(!taken.includes(id));
  for (const other of taken) assert.deepEqual(await fs.readdir(path.join(dataDir, 'rooms', other)), [], 'left as it was');
  assert.deepEqual(await fs.readdir(path.join(dataDir, 'making')), []);
  assert.equal((await list(port)).length, 2);
});

test('a folder that cannot be synced is logged, unless the system has no such thing', async (t) => {
  const tried = async (stage, code, platform) => {
    const logs = [];
    const fail = (now) => { if (now === stage) throw failure(code); };
    let closed = 0;
    await fsyncDir({
      open: async () => { fail('open'); return { sync: async () => fail('sync'), close: async () => { closed++; } }; },
    }, '/some/folder', (kind, message) => logs.push(`${kind}: ${message}`), platform);
    assert.equal(closed, stage === 'open' ? 0 : 1);
    return logs.length;
  };
  for (const platform of ['linux', 'darwin', 'win32']) {
    assert.equal(await tried('none', '', platform), 0);
    for (const code of ['EINVAL', 'ENOTSUP']) assert.equal(await tried('sync', code, platform), 0, `${platform} ${code}`);
    for (const stage of ['open', 'sync']) {
      assert.equal(await tried(stage, 'EIO', platform), 1, `${platform} ${stage}`);
      for (const code of ['EPERM', 'EACCES', 'EISDIR']) {
        assert.equal(await tried(stage, code, platform), platform === 'win32' ? 0 : 1, `${platform} ${stage} ${code}`);
      }
    }
  }
  // In the server: every place that syncs a folder says so, once in a while, and goes on.
  let broken = '';
  const hooked = hookedFs(async (name, [dir]) => { if (name === 'sync' && broken && path.basename(dir) === broken) throw failure('EIO'); });
  const { port, dataDir, logs } = await start(t, { fs: hooked, mono: () => 0 });
  const failures = () => logs.filter((l) => l.includes('confirmar a gravação')).length;
  broken = 'rooms';
  const id = await make(port);
  await make(port);
  assert.equal(failures(), 1, `logged once, not every time: ${logs.join(' | ')}`);
  broken = id;
  const { port: port2, logs: logs2 } = await start(t, { fs: hooked, dataDir });
  const c = await join(port2, 'player-one', { room: id });
  c.send({ t: 'buy', id: 'shoes' });
  await until(async () => (await readJson(dataDir, 'rooms', id, 'save.json')).state.wallet === 90, 'saved all the same');
  await until(() => logs2.some((l) => l.startsWith(`dados: sala ${id}: não consegui confirmar`) && l.includes('EIO')), 'its own log line');
});

// ---------------------------------------------------------------------------
// Codes
// ---------------------------------------------------------------------------

test('wrong codes: five tries over HTTP and WebSocket together, then waits that double up to ten minutes', async (t) => {
  let ms = 0;
  const { port } = await start(t, { mono: () => ms });
  const id = await make(port, 'Ours', CODE);
  const other = await make(port, 'Other', '1111');
  const wrongJoin = () => refusal(port, 'player-one', { room: id, code: '0000' });
  const wrongDelete = () => remove(port, id, { code: '0000' });
  for (let i = 0; i < 10; i++) { // no code at all is refused, but not a try
    assert.deepEqual(await refusal(port, 'player-one', { room: id }), { t: 'err', code: 'code' });
    assert.deepEqual((await remove(port, id)).json, { error: 'code' });
  }
  // A right code starts the count again.
  for (let i = 0; i < 4; i++) await wrongJoin();
  await (await join(port, 'player-one', { room: id, code: CODE })).leave();
  await until(async () => (await list(port))[1].players === 0, 'empty again');
  for (let i = 0; i < 2; i++) assert.deepEqual(await wrongJoin(), { t: 'err', code: 'code' });
  for (let i = 0; i < 3; i++) assert.deepEqual((await wrongDelete()).json, { error: 'code' });

  for (const seconds of [30, 60, 120, 240, 480, 600, 600]) {
    for (const code of ['0000', CODE]) { // the right one too; and waiting tries make it no longer
      assert.deepEqual(await refusal(port, 'player-one', { room: id, code }), { t: 'err', code: 'wait', seconds });
      const res = await remove(port, id, { code });
      assert.deepEqual([res.status, res.json], [429, { error: 'wait', seconds }]);
    }
    ms += seconds * 1000 - 1;
    assert.equal((await remove(port, id, { code: CODE })).json.seconds, 1);
    ms += 1;
    assert.deepEqual((await wrongDelete()).json, { error: 'code' });
  }
  // Neither another address nor another room is affected.
  const elsewhere = await join(port, 'player-two', { room: id, code: CODE, localAddress: '127.0.0.2' });
  assert.equal(elsewhere.msg.t, 'welcome');
  assert.equal((await join(port, 'player-three', { room: other, code: '1111' })).msg.t, 'welcome');
  ms += 600_000;
  assert.equal((await join(port, 'player-one', { room: id, code: CODE })).msg.t, 'welcome');
});

test('a closing socket cannot be used for more tries or to slip in', async (t) => {
  const { port } = await start(t);
  const id = await make(port, 'Ours', CODE);
  const watcher = await join(port, 'player-two', { room: id, code: CODE });
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  await new Promise((resolve) => ws.once('open', resolve));
  const seen = [];
  ws.on('message', (data) => seen.push(JSON.parse(data)));
  const closed = new Promise((resolve) => ws.once('close', resolve));
  for (const code of ['0000', '0001', '0002', CODE]) {
    ws.send(JSON.stringify({ t: 'join', v: PROTOCOL, id: 'player-one', name: 'Ana', color: 'mint', room: id, code }));
  }
  await within(closed, 3000, 'closed');
  assert.deepEqual(seen, [{ t: 'err', code: 'code' }]);
  await sleep(200);
  const pids = watcher.seen.flatMap((m) => m.ev ?? []).map((e) => e.pid);
  assert.ok(pids.includes('player-two') && !pids.includes('player-one'), `never inside, not even for a moment: ${pids}`);
});

test('odd codes in a join are wrong codes, not errors', async (t) => {
  const { port } = await start(t);
  const id = await make(port, 'Ours', CODE);
  for (const code of [Number(CODE), [CODE], `${CODE} `, { toString: 1 }]) {
    assert.equal((await refusal(port, 'player-one', { room: id, code })).code, 'code', JSON.stringify(code));
  }
});

test('the bookkeeping of wrong tries is bounded and forgets the oldest address first', async () => {
  const rooms = await createRooms({
    dataDir: await tempDir(), sim: fakeSim, now: Date.now, mono: () => 0, fsp: fs, createLog: () => () => {},
  });
  const { id } = await rooms.make('Ours', CODE);
  const { checkCode } = rooms.get(id);
  for (let i = 0; i < 5; i++) checkCode('oldest', '0000');
  assert.equal(checkCode('oldest', CODE).error, 'wait');
  for (let a = 0; a < 999; a++) checkCode(`address ${a}`, '0000');
  assert.equal(checkCode('oldest', CODE).error, 'wait', 'a thousand addresses are remembered');
  for (let i = 0; i < 5; i++) checkCode('newest', '0000');
  assert.equal(checkCode('newest', CODE).error, 'wait');
  assert.equal(checkCode('oldest', CODE), null, 'and no more');
});

test('codes never appear in answers to strangers or in the log', async (t) => {
  const dataDir = await tempDir();
  await writeRoom(dataDir, 'goodroom', { code: CODE });
  const broken = await writeRoom(dataDir, 'brokenrm');
  await fs.writeFile(path.join(broken, 'room.json'), `{"code":"${CODE}",,}`); // a JSON error would quote this
  await writeRoom(dataDir, 'badfield', { code: CODE, name: 7 });
  let failing = false;
  const hooked = hookedFs((name, [file]) => { if (failing && String(file).includes('goodroom')) throw new Error('disk full'); });
  const { port, logs, srv } = await start(t, { dataDir, fs: hooked });
  const texts = [];
  texts.push((await request(port, 'GET', LIST)).text);
  texts.push((await remove(port, 'goodroom', { code: '0000' })).text, (await remove(port, 'goodroom')).text);
  texts.push(JSON.stringify(await refusal(port, 'player-one', { room: 'goodroom', code: '0000' })));
  texts.push((await post(port, LIST, `{"name":"x","code":"${CODE}",,}`)).text);
  const c = await join(port, 'player-one', { room: 'goodroom', code: CODE });
  texts.push((await remove(port, 'goodroom', { code: CODE })).text);
  failing = true;
  c.send({ t: 'buy', id: 'shoes' });
  await c.until(upgraded);
  await c.leave();
  await until(() => logs.some((l) => l.includes('disk full')), 'a logged failure');
  texts.push((await remove(port, 'goodroom', { code: CODE })).text);
  await assert.rejects(srv.close());
  assert.ok(logs.some((l) => l.includes('brokenrm')) && logs.some((l) => l.includes('badfield')), logs.join(' | '));
  for (const text of [...texts, ...logs]) assert.ok(!text.includes(CODE), text);
});

// ---------------------------------------------------------------------------
// Trouble in one room stays there
// ---------------------------------------------------------------------------

test('broken rooms and odd folders are left alone, logged and not counted', async (t) => {
  const dataDir = await tempDir();
  await writeRoom(dataDir, 'goodroom', {}, { wallet: 55 });
  const broken = {
    aaaaaaa1: 'not json', aaaaaaa2: 'null', aaaaaaa3: '[]',
    aaaaaaa4: JSON.stringify({ version: 2, id: 'aaaaaaa4', name: 'x', code: null, madeAt: 1 }),
    aaaaaaa5: JSON.stringify({ version: 1, id: 'goodroom', name: 'x', code: null, madeAt: 1 }),
    aaaaaaa6: JSON.stringify({ version: 1, id: 'aaaaaaa6', name: 'x', madeAt: 1 }), // not to be opened to everybody
    aaaaaaa7: JSON.stringify({ version: 1, id: 'aaaaaaa7', name: 'x', code: '12', madeAt: 1 }),
    aaaaaaa8: JSON.stringify({ version: 1, id: 'aaaaaaa8', name: null, code: null, madeAt: 1 }),
    aaaaaaa9: JSON.stringify({ version: 1, id: 'aaaaaaa9', name: 'x', code: null, madeAt: '1' }),
  };
  for (const [id, text] of Object.entries(broken)) await fs.writeFile(path.join(await writeRoom(dataDir, id), 'room.json'), text);
  for (const odd of ['first', '__proto__', 'UPPERCAS', 'with space', 'new\nline']) await writeRoom(dataDir, odd);
  await fs.mkdir(path.join(dataDir, 'rooms', 'emptyone'));
  await fs.writeFile(path.join(dataDir, 'rooms', 'justfile'), 'x');
  const before = (await fs.readdir(path.join(dataDir, 'rooms'))).sort();
  const { port, logs, srv } = await start(t, { dataDir });
  assert.deepEqual((await list(port)).map((r) => r.id), ['first', 'goodroom']);
  assert.equal((await join(port, 'player-one', { room: 'goodroom' })).msg.S.wallet, 55);
  for (const id of [...Object.keys(broken), 'emptyone', 'justfile', 'UPPERCAS', '__proto__']) {
    assert.ok(logs.some((l) => l.includes(`"${id}"`)), `${id} is logged`);
  }
  assert.ok(logs.every((l) => !l.includes('\n')), 'a folder name cannot write its own log line');
  for (let i = 2; i < MAX_ROOMS; i++) await make(port); // none of them took a place
  await srv.close();
  const after = await fs.readdir(path.join(dataDir, 'rooms'));
  assert.deepEqual(before.filter((f) => !after.includes(f)), []);
  for (const [id, text] of Object.entries(broken)) assert.equal(await fs.readFile(path.join(dataDir, 'rooms', id, 'room.json'), 'utf8'), text);
});

test('a room whose save cannot be read or set aside is left out; the others start', async (t) => {
  const dataDir = await tempDir();
  const dir = await writeRoom(dataDir, 'stuckone');
  await fs.writeFile(path.join(dir, 'save.json'), 'garbage');
  const lost = await writeRoom(dataDir, 'lostsave');
  await fs.writeFile(path.join(lost, 'save.json'), 'garbage');
  await writeRoom(dataDir, 'goodroom', {}, { wallet: 55 });
  const hooked = hookedFs((name, [file]) => {
    if (['rename', 'copyFile'].includes(name) && file.includes('stuckone')) throw new Error('read only');
  });
  const { port, logs } = await start(t, { dataDir, fs: hooked });
  assert.deepEqual((await list(port)).map((r) => r.id).sort(), ['first', 'goodroom', 'lostsave']);
  assert.equal((await join(port, 'player-one', { room: 'goodroom' })).msg.S.wallet, 55);
  assert.equal(await fs.readFile(path.join(dir, 'save.json'), 'utf8'), 'garbage', 'untouched');
  assert.ok((await fs.readdir(lost)).some((f) => f.startsWith('save.corrupt-')), 'the usual rescue where it is possible');
  assert.ok(logs.some((l) => l.includes('stuckone') && l.includes('guardar uma cópia')), logs.join(' | '));
});

test('a passing read error loses no save and no room', async (t) => {
  const dataDir = await tempDir();
  await fs.writeFile(path.join(dataDir, 'save.json'), JSON.stringify({ version: 1, savedAt: Date.now(), emptySince: null, state: { wallet: 777 } }));
  await writeRoom(dataDir, 'goodroom', {}, { wallet: 55 });
  const failures = new Map();
  const hooked = hookedFs((name, [file]) => {
    if (name !== 'readFile') return;
    const n = failures.get(file) ?? 0;
    failures.set(file, n + 1);
    if (n < 2) throw failure(n ? 'EMFILE' : 'EIO');
  });
  const { port } = await start(t, { dataDir, fs: hooked });
  assert.equal((await join(port, 'player-one')).msg.S.wallet, 777);
  assert.equal((await join(port, 'player-two', { room: 'goodroom' })).msg.S.wallet, 55);
  assert.deepEqual((await fs.readdir(dataDir)).filter((f) => f.includes('corrupt')), []);
});

test('files that cannot be read stay untouched: the first room refuses to start, another is left out', async (t) => {
  const good = JSON.stringify({ version: 1, savedAt: Date.now(), emptySince: null, state: { wallet: 777 } });
  // Whichever of the two files it is, also when the other one is broken and would be set aside.
  for (const [save, bak, unreadable] of [[good, good, 'save.json'], ['garbage', good, 'save.bak.json'], [null, good, 'save.bak.json']]) {
    const dataDir = await tempDir();
    const files = { 'save.json': save, 'save.bak.json': bak, 'save.json.tmp-1-1': 'half' };
    for (const [name, text] of Object.entries(files)) if (text) await fs.writeFile(path.join(dataDir, name), text);
    const before = await fs.readdir(dataDir);
    const hooked = hookedFs((name, [file]) => { if (name === 'readFile' && path.basename(file) === unreadable) throw failure('EIO'); });
    await assert.rejects(start(t, { dataDir, fs: hooked }), (err) => {
      assert.equal(err.code, 'SAVE_UNREADABLE');
      assert.ok(err.message.includes(`${unreadable} existe, mas não consegui ler (EIO`), err.message);
      return true;
    });
    assert.deepEqual(await fs.readdir(dataDir), before);
    for (const name of before) assert.equal(await fs.readFile(path.join(dataDir, name), 'utf8'), files[name]);
  }
  const dataDir = await tempDir();
  const dir = await writeRoom(dataDir, 'badsaves', {}, { wallet: 66 });
  await writeRoom(dataDir, 'badrooms', { madeAt: 2 });
  await writeRoom(dataDir, 'goodroom', { madeAt: 3 });
  const hooked = hookedFs((name, [file]) => {
    if (name === 'readFile' && (file.endsWith(path.join('badsaves', 'save.json')) || file.endsWith(path.join('badrooms', 'room.json')))) throw failure('EIO');
  });
  const { port, logs } = await start(t, { dataDir, fs: hooked });
  assert.deepEqual((await list(port)).map((r) => r.id), ['first', 'goodroom']);
  for (const id of ['badsaves', 'badrooms']) assert.ok(logs.some((l) => l.includes(id) && l.includes('não consegui ler')), logs.join(' | '));
  assert.deepEqual((await fs.readdir(dir)).sort(), ['room.json', 'save.json']);
  assert.equal((await readJson(dir, 'save.json')).state.wallet, 66);
});

test('a failing save disturbs no other room; close() saves all it can and then fails', async (t) => {
  const dataDir = await tempDir();
  let bad = null;
  const hooked = hookedFs((name, [file]) => { if (name === 'writeFile' && bad && file.includes(bad)) throw new Error('disk full'); });
  const { port, logs, srv } = await start(t, { dataDir, fs: hooked });
  bad = await make(port, 'Bad');
  const good = await make(port, 'Good');
  const clients = [];
  for (const [i, room] of ['first', bad, good].entries()) {
    const c = await join(port, `player-${i}00`, { room });
    c.send({ t: 'buy', id: 'shoes' });
    await c.until(upgraded);
    clients.push(c);
  }
  await until(async () => (await readJson(dataDir, 'rooms', good, 'save.json')).state.wallet === 90, 'the good one saves');
  assert.ok(logs.some((l) => l.startsWith('dados:') && l.includes(bad) && l.includes('disk full')), logs.join(' | '));
  for (const c of clients) c.send({ t: 'buy', id: 'soil' });
  for (const c of clients) await c.until((m) => m.S?.wallet === 80);
  const late = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  await new Promise((resolve) => late.once('open', resolve));
  let answers = 0;
  late.on('message', () => { answers++; });
  const closing = srv.close(); // the bad room is tried three times, meanwhile the others are saved already
  late.send(JSON.stringify({ t: 'join', v: PROTOCOL, id: 'player-late', name: 'Ana', color: 'mint', room: good }));
  await assert.rejects(within(closing, 5000, 'close'), /save failed/);
  assert.equal(answers, 0, 'nobody starts playing after the last save');
  assert.equal((await readJson(dataDir, 'save.json')).state.wallet, 80);
  assert.equal((await readJson(dataDir, 'rooms', good, 'save.json')).state.wallet, 80);
  assert.equal(await exists(dataDir, 'rooms', bad, 'save.json'), false);
});

// ---------------------------------------------------------------------------
// Hostile input
// ---------------------------------------------------------------------------

test('malformed requests are refused and make nothing', async (t) => {
  const { port, dataDir } = await start(t);
  const bad = async (promise, label) => {
    const res = await promise;
    assert.deepEqual([res.status, res.json, res.headers['cache-control']], [400, { error: 'bad' }, 'no-store'], label);
  };
  const ok = { name: 'Fine', code: null };
  for (const body of [
    '', '{', 'null', '[]', '"x"', '5', '{}', { name: 'Fine' }, { code: null }, { ...ok, name: '' }, { ...ok, name: '   ' },
    { ...ok, name: 'x'.repeat(ROOM_NAME_MAX + 1) }, { ...ok, name: 'a\u0000b' }, { ...ok, name: 'a\nb' }, { ...ok, name: 'a\u0085b' },
    { ...ok, name: 5 }, { ...ok, name: ['Fine'] }, { ...ok, name: null },
    { ...ok, code: '' }, { ...ok, code: '123' }, { ...ok, code: '12345' }, { ...ok, code: '12a4' }, { ...ok, code: '1234\n' },
    { ...ok, code: 1234 }, { ...ok, code: '\u0661\u0662\u0663\u0664' }, { ...ok, code: ['1234'] }, { ...ok, code: false },
    '{"__proto__":{"name":"Fine","code":null}}',
    Buffer.from([...Buffer.from('{"name":"'), 0xff, 0xfe, ...Buffer.from('","code":null}')]),
    { ...ok, more: 'x'.repeat(1024) },
  ]) await bad(post(port, LIST, body), JSON.stringify(body));
  for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'application/jsonp', '']) {
    await bad(post(port, LIST, ok, { headers: { 'Content-Type': type } }), type);
  }
  await bad(post(port, LIST, ok, { headers: {} }), 'no type');
  const id = await make(port, 'x'.repeat(ROOM_NAME_MAX), CODE);
  for (const code of ['', '12', 7351, {}, [CODE]]) await bad(remove(port, id, { code }), JSON.stringify(code));
  assert.equal((await post(port, LIST, ok, { headers: { 'Content-Type': 'Application/JSON; charset=utf-8' } })).status, 201);
  assert.equal((await list(port)).length, 3);
  assert.equal((await fs.readdir(path.join(dataDir, 'rooms'))).length, 2);
  assert.equal({}.name, undefined);
});

test('ids that are paths or names of object parts are no rooms', async (t) => {
  const { port, dataDir } = await start(t);
  await writeRoom(dataDir, 'unlisted');
  for (const id of ['..', '../..', '%2e%2e', '..%2f..', '.', '', '__proto__', 'constructor', 'toString', 'unlisted', 'FIRST', '%66irst', 'a'.repeat(5000)]) {
    const res = await remove(port, id);
    assert.ok([404, 405].includes(res.status), `${id}: ${res.status}`);
  }
  assert.deepEqual(await fs.readdir(dataDir), ['rooms']);
  assert.deepEqual(await fs.readdir(path.join(dataDir, 'rooms')), ['unlisted']);
});

test('pages of other origins can neither make nor delete rooms', async (t) => {
  const { port } = await start(t);
  const id = await make(port);
  const from = (origin) => ({ headers: { ...JSON_TYPE, Origin: origin } });
  for (const origin of ['http://evil.example', `http://127.0.0.1:${port + 1}`, 'null', 'nonsense']) {
    for (const res of [await post(port, LIST, { name: 'Evil', code: null }, from(origin)), await remove(port, id, {}, from(origin))]) {
      assert.deepEqual([res.status, res.json], [403, { error: 'origin' }], origin);
      assert.equal(res.headers['access-control-allow-origin'], undefined);
    }
  }
  assert.equal((await list(port)).length, 2);
  assert.equal((await remove(port, id, {}, from(`http://127.0.0.1:${port}`))).status, 200);
});

test('huge and slow bodies are cut off while the server goes on', async (t) => {
  const { port } = await start(t);
  // What a raw connection gets for a request whose body goes on and on, until the server hangs up.
  const raw = (head, chunk, every) => within(new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1');
    let text = '';
    let sent = 0;
    socket.write(`POST /api/rooms HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nContent-Type: application/json\r\n${head}\r\n\r\n`);
    const timer = setInterval(() => { sent += chunk.length; socket.write(chunk); }, every);
    socket.on('data', (d) => { text += d; });
    socket.on('error', () => {});
    socket.on('close', () => { clearInterval(timer); resolve({ text, sent }); });
  }), 9000, 'the server hangs up');
  const [declared, endless, slow] = await Promise.all([
    raw('Content-Length: 1000000000', 'x', 50),
    raw('Transfer-Encoding: chunked', `400\r\n${'x'.repeat(1024)}\r\n`, 20),
    raw('Content-Length: 100', ' ', 200),
    (async () => { // others are served meanwhile
      for (let i = 0; i < 10; i++) { assert.equal((await list(port)).length, 1); await sleep(100); }
    })(),
  ]);
  for (const { text } of [declared, endless, slow]) assert.match(text, /^HTTP\/1\.1 400 [^]*\{"error":"bad"\}$/);
  assert.ok(endless.sent < 100_000, `cut off early: ${endless.sent}`);
  assert.equal((await list(port)).length, 1);
});

test('other methods and paths, static files, and data/ stays private', async (t) => {
  const base = await tempDir();
  const [clientDir, sharedDir, dataDir] = ['client', 'shared', 'data'].map((d) => path.join(base, d));
  await fs.mkdir(clientDir);
  await fs.mkdir(sharedDir);
  await fs.writeFile(path.join(clientDir, 'index.html'), '<h1>hi</h1>');
  const { port } = await start(t, { clientDir, sharedDir, dataDir });
  const id = await make(port, 'Ours', CODE);
  for (const method of ['PUT', 'DELETE', 'OPTIONS']) assert.equal((await request(port, method, LIST)).status, 405, method);
  assert.equal((await request(port, 'GET', `${LIST}/${id}/delete`)).status, 405);
  assert.equal((await list(port)).length, 2);
  const head = await request(port, 'HEAD', LIST);
  assert.deepEqual([head.status, head.text], [200, '']);
  assert.equal((await request(port, 'GET', `/?room=${id}&code=${CODE}`)).text, '<h1>hi</h1>', 'an invitation opens the page');
  for (const url of ['/api', '/api/', '/api/rooms/', `/api/rooms/${id}`]) assert.equal((await request(port, 'GET', url)).status, 404, url);
  const file = `data/rooms/${id}/room.json`;
  for (const url of [
    `/${file}`, `/../${file}`, `/..%2f${file}`, `/%2e%2e/${file}`, `/shared/../${file}`, `/shared/%2e%2e/${file}`,
    `/api/rooms/../../../${file}`, `/api/rooms/${id}/room.json`, `/rooms/${id}/room.json`,
  ]) {
    const res = await request(port, 'GET', url);
    assert.equal(res.status, 404, url);
    assert.ok(!res.text.includes(CODE));
  }
});
