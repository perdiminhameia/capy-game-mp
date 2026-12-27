// What the tests of the public server share: a small game, a server on its own folder, HTTP requests and players.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { PROTOCOL } from '../shared/config.js';
import { PLAYER_NAMES, ROOM_NAMES } from '../shared/names.js';
import { createPublicServer } from '../server/public.js';
import { WebSocket } from '../vendor/ws/wrapper.mjs';

export const ORIGIN = 'https://springs.example';
export const CONTACT = 'oi@springs.example';
export const ID_RE = /^[a-z0-9]{16}$/;
export const [NAME] = PLAYER_NAMES;
export const [ROOM] = ROOM_NAMES;
export const HOUR = 3600_000;
export const DAY = 24 * HOUR;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const within = (promise, ms, label) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms: ${label}`)), ms);
  promise.then(resolve, reject).finally(() => clearTimeout(timer));
});
export async function until(check, label) {
  for (let i = 0; i < 400; i++) {
    try { const value = await check(); if (value) return value; } catch {}
    await sleep(10);
  }
  throw new Error(`never happened: ${label}`);
}
export function gate() {
  let open;
  const passed = new Promise((resolve) => { open = resolve; });
  return { passed, open };
}

// 100 coins, an upgrade costs 10; `loads`: what every state that was ever built came from.
export function createSim() {
  const sim = {
    loads: [],
    createState(saved) {
      sim.loads.push(saved ?? null);
      return { wallet: 100, earned: 100, time: 0, upgrades: {}, ...structuredClone(saved ?? {}), players: {}, _ev: [] };
    },
    addPlayer(S, { id, name }) { S.players[id] = { id, name }; S._ev.push({ e: 'join', pid: id }); },
    removePlayer(S, id) { delete S.players[id]; },
    movePlayer(S, id, { x }) { S.players[id].x = x; },
    buyUpgrade(S, id) { S.wallet -= 10; S._ev.push({ e: 'bought', id }); return true; },
    dropCarry() {},
    emote(S, pid, k) { S._ev.push({ e: 'emote', pid, k }); },
    step(S, dt) { S.time += dt; return S._ev.splice(0); },
    serialize: ({ wallet, earned, time, upgrades }) => ({ wallet, earned, time, upgrades }),
    view: ({ _ev, ...S }) => S,
    awayCoins: () => 0,
  };
  return sim;
}

export const tempDir = () => fs.mkdtemp(path.join(os.tmpdir(), 'capy-pub-'));
export const readJson = async (...parts) => JSON.parse(await fs.readFile(path.join(...parts), 'utf8'));
export const exists = (...parts) => fs.access(path.join(...parts)).then(() => true, () => false);

export async function start(t, options = {}) {
  const dataDir = options.dataDir ?? await tempDir();
  const logs = options.logs ?? [];
  const sim = options.sim ?? createSim();
  const srv = await createPublicServer({ port: 0, origin: ORIGIN, contact: CONTACT, logger: (line) => logs.push(line), ...options, sim, dataDir });
  t.after(() => within(srv.close(), 5000, 'close').catch(() => {}));
  return { srv, port: srv.port, game: srv.game, dataDir, logs, sim };
}

export function request(port, method, url, { body, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: url, headers }, (res) => {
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
export const from = (address) => ({ 'X-Forwarded-For': address });
export const post = (port, url, body, headers = {}) => request(port, 'POST', url, {
  body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...headers },
});
export async function make(port, name = ROOM) {
  const res = await post(port, '/api/rooms', { name });
  assert.equal(res.status, 201, res.text);
  assert.match(res.json.id, ID_RE);
  return res.json.id;
}
// What the owner sees instead of an id.
export const refOf = (id) => createHash('sha256').update(id).digest('hex').slice(0, 12);
export const find = async (port, ...ids) => (await post(port, '/api/rooms/find', { ids })).json.rooms;

// An open socket that keeps what it hears.
export async function connect(port, headers = {}, options = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers, ...options });
  const seen = [];
  const client = { ws, seen, closed: new Promise((resolve) => ws.once('close', (code, reason) => resolve(String(reason)))) };
  ws.on('message', (data) => seen.push(JSON.parse(data)));
  await within(new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('unexpected-response', (req, res) => { res.resume(); reject(Object.assign(new Error(`HTTP ${res.statusCode}`), { status: res.statusCode, headers: res.headers })); });
    ws.once('error', reject);
  }), 3000, 'open');
  client.send = (msg) => ws.send(JSON.stringify(msg));
  client.until = (pred, label = 'message') => until(() => seen.find(pred), `${label}; ${JSON.stringify(seen.slice(-2)).slice(0, 300)}`);
  client.leave = async () => { ws.close(); await within(client.closed, 3000, 'socket close'); };
  client.join = (id, room, more = {}) => client.send({ t: 'join', v: PROTOCOL, id, name: NAME, color: 'mint', room, ...more });
  client.buy = async () => { // the wallet in the first snapshot that must know about it
    const n = client.asked = (client.asked ?? 1e6) + 1;
    client.send({ t: 'buy', id: 'shoes' });
    client.send({ t: 'ping', n });
    const answered = () => seen.findIndex((m) => m.t === 'pong' && m.n === n);
    return (await until(() => answered() >= 0 && seen.slice(answered()).find((m) => m.t === 'snap'), 'bought')).S.wallet;
  };
  return client;
}
export async function join(port, id, room, headers) {
  const client = await connect(port, headers);
  client.join(id, room);
  client.msg = await client.until((m) => m.t === 'welcome' || m.t === 'err', 'welcome');
  return client;
}
export async function enter(port, id, room) {
  const client = await join(port, id, room);
  assert.equal(client.msg.t, 'welcome', JSON.stringify(client.msg));
  return client;
}
export async function refusal(port, id, room, headers) {
  const client = await join(port, id, room, headers);
  assert.equal(client.msg.t, 'err', JSON.stringify(client.msg));
  await within(client.closed, 3000, 'the server closes a refused socket');
  return client.msg;
}

// The real file system, with `hook(name, path)` awaited before every operation, also those on open files.
export function hookedFs(hook) {
  const wrapped = { ...fs };
  for (const name of ['mkdir', 'rename', 'readFile', 'readdir', 'unlink', 'copyFile', 'link', 'lstat', 'rm']) {
    wrapped[name] = async (file, ...args) => { await hook(name, String(file)); return fs[name](file, ...args); };
  }
  wrapped.open = async (file, ...args) => {
    await hook('open', String(file));
    const handle = await fs.open(file, ...args);
    for (const name of ['writeFile', 'sync']) {
      const original = handle[name].bind(handle);
      handle[name] = async (...more) => { await hook(name, String(file)); return original(...more); };
    }
    return handle;
  };
  return wrapped;
}
export const failure = (code, file) => Object.assign(new Error(`${code}: it failed, open '${file}'`), { code });

export async function writeRoom(dataDir, id, { madeAt = 1, save, backup } = {}) {
  const dir = path.join(dataDir, 'rooms', id);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'room.json'), JSON.stringify({ version: 1, id, name: ROOM, code: null, madeAt }));
  for (const [file, text] of [['save.json', save], ['save.bak.json', backup]]) {
    if (text !== undefined) await fs.writeFile(path.join(dir, file), typeof text === 'string' ? text : JSON.stringify(text));
  }
  return dir;
}
export const saveOf = (wallet, savedAt, emptySince = savedAt) => ({ version: 1, savedAt, emptySince, state: { wallet, earned: wallet } });
// Every file below a folder: {relative path: text}.
export async function allFiles(dir) {
  const out = {};
  for (const entry of await fs.readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    out[path.relative(dir, file)] = await fs.readFile(file, 'utf8');
  }
  return out;
}
