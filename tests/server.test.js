import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { createGameServer } from '../server/app.js';
import { WebSocket } from '../vendor/ws/wrapper.mjs';

// ---------------------------------------------------------------------------
// Small fake sim, implementing exactly the API in docs/SPEC.md.
// ---------------------------------------------------------------------------

function viewOf(S) {
  if (Array.isArray(S)) return S.map(viewOf);
  if (S && typeof S === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(S)) {
      if (k.startsWith('_')) continue;
      out[k] = typeof v === 'number' ? Math.round(v * 100) / 100 : viewOf(v);
    }
    return out;
  }
  return S;
}

function createFakeSim() {
  return {
    createState(saved) {
      const S = {
        time: saved?.time ?? 0,
        wallet: saved?.wallet ?? 100,
        earned: saved?.earned ?? 100,
        unlocked: { ...(saved?.unlocked || {}) },
        pads: { ...(saved?.pads || {}) },
        upgrades: { ...(saved?.upgrades || {}) },
        players: {},
        helpers: [],
        guests: [],
        sources: {},
        machines: { ...(saved?.machines || {}) },
        piles: { ...(saved?.piles || {}) },
        done: saved?.done ?? false,
        _secret: 'hidden',
        _pending: [],
      };
      return S;
    },
    addPlayer(S, { id, name, color }) {
      S.players[id] = { id, name, color, x: 0, z: -4, ry: 0, moving: false, carry: [], emote: null };
      S._pending.push({ e: 'join', pid: id, name, x: 0, z: -4 });
    },
    removePlayer(S, id) {
      const p = S.players[id];
      delete S.players[id];
      S._pending.push({ e: 'leave', pid: id, name: p?.name || '' });
    },
    movePlayer(S, id, { x, z, ry, moving }) {
      const p = S.players[id];
      if (p) { p.x = x; p.z = z; p.ry = ry; p.moving = moving; }
    },
    buyUpgrade(S, upgradeId) {
      if (!['shoes', 'basket', 'soil', 'machines', 'service', 'helpers'].includes(upgradeId)) return false;
      if (S.wallet < 50) return false;
      S.wallet -= 50;
      const level = (S.upgrades[upgradeId] || 0) + 1;
      S.upgrades[upgradeId] = level;
      S._pending.push({ e: 'upgrade', id: upgradeId, level });
      return true;
    },
    dropCarry(S, id) {
      const p = S.players[id];
      if (p) p.carry = [];
    },
    emote(S, id, k) {
      const p = S.players[id];
      if (p) p.emote = { k, until: S.time + 2.5 };
      S._pending.push({ e: 'emote', pid: id, k });
    },
    step(S, dt) {
      S.time += dt;
      const evs = S._pending.splice(0, S._pending.length);
      if (!S.unlocked.tree2 && S.time >= 0.5) {
        S.unlocked.tree2 = true;
        evs.push({ e: 'unlock', id: 'tree2', x: -5.5, z: -12.4 });
      }
      return evs;
    },
    serialize(S) {
      return {
        wallet: S.wallet, earned: S.earned, unlocked: S.unlocked, pads: S.pads,
        upgrades: S.upgrades, machines: S.machines, piles: S.piles, time: S.time, done: S.done,
      };
    },
    view(S) { return viewOf(S); },
    awayCoins(S, seconds) {
      return seconds >= 60 ? 7 : 0;
    },
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeCollector(ws) {
  const buffer = [];
  const waiters = [];
  ws.on('message', (data) => {
    let parsed;
    try { parsed = JSON.parse(data.toString()); } catch { parsed = { __raw: data.toString() }; }
    const idx = waiters.findIndex((w) => w.pred(parsed));
    if (idx >= 0) {
      const [w] = waiters.splice(idx, 1);
      clearTimeout(w.timer);
      w.resolve(parsed);
    } else {
      buffer.push(parsed);
    }
  });
  return {
    buffer,
    async next(pred, timeout = 3000, label = 'message') {
      const idx = buffer.findIndex(pred);
      if (idx >= 0) return buffer.splice(idx, 1)[0];
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          const i = waiters.findIndex((w) => w.timer === timer);
          if (i >= 0) waiters.splice(i, 1);
          reject(new Error(`timed out waiting for ${label}`));
        }, timeout);
        waiters.push({ pred, resolve, timer });
      });
    },
    async waitFor(pred, timeout = 3000, label = 'message') {
      // Consume snaps until one matches; discard non-matching ones of
      // the same general kind by waiting for a matching message.
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        const msg = await this.next((m) => m.t === 'snap', Math.max(1, deadline - Date.now()), label);
        if (pred(msg)) return msg;
      }
      throw new Error(`timed out waiting for ${label}`);
    },
  };
}

function connect(port, options = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, options);
    const onError = (err) => reject(err);
    ws.once('error', onError);
    ws.once('open', () => { ws.removeListener('error', onError); resolve(ws); });
  });
}

function send(ws, obj) { ws.send(JSON.stringify(obj)); }

async function joinClient(port, { id, name = 'Ana', color = 'caramel', v = 1 } = {}) {
  const ws = await connect(port);
  const coll = makeCollector(ws);
  send(ws, { t: 'join', v, id, name, color });
  const msg = await coll.next((m) => m.t === 'welcome' || m.t === 'err', 3000, 'welcome/err');
  return { ws, coll, msg };
}

async function closeWs(ws) {
  if (!ws || ws.readyState === WebSocket.CLOSED) return;
  await new Promise((resolve) => {
    const timer = setTimeout(() => { try { ws.terminate(); } catch {} resolve(); }, 1000);
    ws.once('close', () => { clearTimeout(timer); resolve(); });
    try { ws.close(); } catch { resolve(); }
  });
}

function httpRequest(port, { method = 'GET', path: p, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function startServer(t, { dataDir, clientDir, sharedDir, sim } = {}) {
  const dir = dataDir ?? (await fs.mkdtemp(path.join(os.tmpdir(), 'capy-data-')));
  const opts = { port: 0, host: '127.0.0.1', dataDir: dir, sim: sim ?? createFakeSim() };
  if (clientDir) opts.clientDir = clientDir;
  if (sharedDir) opts.sharedDir = sharedDir;
  const srv = await createGameServer(opts);
  t.after(async () => { try { await srv.close(); } catch {} });
  return { srv, dataDir: dir, port: srv.port };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test('join / welcome / snap, ping, move, buy', async (t) => {
  const { port } = await startServer(t);
  const { ws, coll, msg } = await joinClient(port, { id: 'player-one' });
  try {
    assert.equal(msg.t, 'welcome');
    assert.equal(msg.v, 1);
    assert.equal(msg.you, 'player-one');
    assert.equal(msg.away, 0);
    assert.equal(msg.S.wallet, 100);
    assert.equal(msg.S._secret, undefined, 'view strips _ fields');
    assert.ok(msg.S.players['player-one']);

    const snap = await coll.next((m) => m.t === 'snap', 3000, 'snap');
    assert.ok(snap.S && Array.isArray(snap.ev));

    send(ws, { t: 'ping', n: 42 });
    assert.deepEqual(await coll.next((m) => m.t === 'pong', 2000, 'pong'), { t: 'pong', n: 42 });

    send(ws, { t: 'move', x: 1.5, z: -3, ry: 0.5, moving: true });
    send(ws, { t: 'buy', id: 'shoes' });
    const snapUpgrade = await coll.waitFor((m) => m.ev.some((e) => e.e === 'upgrade' && e.id === 'shoes'), 3000, 'upgrade snap');
    assert.equal(snapUpgrade.S.upgrades.shoes, 1);
    assert.equal(snapUpgrade.S.wallet, 50);
    assert.equal(snapUpgrade.S.players['player-one'].x, 1.5);
  } finally {
    await closeWs(ws);
  }
});

test('version mismatch gets err version and closes', async (t) => {
  const { port } = await startServer(t);
  const ws = await connect(port);
  const coll = makeCollector(ws);
  send(ws, { t: 'join', v: 999, id: 'player-one', name: 'Ana', color: 'caramel' });
  assert.deepEqual(await coll.next((m) => m.t === 'err'), { t: 'err', code: 'version' });
  await new Promise((resolve) => ws.once('close', resolve));
  // Server is still alive.
  const { ws: ws2, msg } = await joinClient(port, { id: 'player-two' });
  assert.equal(msg.t, 'welcome');
  await closeWs(ws2);
});

test('5th player gets err full', async (t) => {
  const { port } = await startServer(t);
  const joined = [];
  try {
    for (const id of ['player-1', 'player-2', 'player-3', 'player-4']) {
      const c = await joinClient(port, { id });
      assert.equal(c.msg.t, 'welcome', `join ${id}`);
      joined.push(c);
    }
    const ws5 = await connect(port);
    const coll5 = makeCollector(ws5);
    send(ws5, { t: 'join', v: 1, id: 'player-5', name: 'Eve', color: 'sky' });
    assert.deepEqual(await coll5.next((m) => m.t === 'err'), { t: 'err', code: 'full' });
    await new Promise((resolve) => ws5.once('close', resolve));
  } finally {
    for (const c of joined) await closeWs(c.ws);
  }
});

test('same-id reconnect replaces old socket and keeps the player', async (t) => {
  const { port } = await startServer(t);
  const first = await joinClient(port, { id: 'reconnect1' });
  assert.equal(first.msg.t, 'welcome');
  const second = await joinClient(port, { id: 'reconnect1' });
  try {
    assert.equal(second.msg.t, 'welcome');
    await new Promise((resolve) => first.ws.once('close', resolve));
    const snap = await second.coll.next((m) => m.t === 'snap', 3000, 'snap after reconnect');
    assert.ok(snap.S.players['reconnect1'], 'player still present after old socket closed');
    send(second.ws, { t: 'ping', n: 7 });
    assert.deepEqual(await second.coll.next((m) => m.t === 'pong'), { t: 'pong', n: 7 });
  } finally {
    await closeWs(second.ws);
  }
});

test('garbage and oversized messages do not crash the server', async (t) => {
  const { port } = await startServer(t);
  const ws = await connect(port);
  const coll = makeCollector(ws);
  try {
    ws.send('not json {');
    assert.equal((await coll.next((m) => m.t === 'err')).code, 'bad');
    send(ws, { t: 'join', v: 1, id: 'short', name: 'Ana', color: 'caramel' });
    assert.equal((await coll.next((m) => m.t === 'err')).code, 'bad');
    send(ws, { t: 'join', v: 1, id: 'valid-id-1', name: 'ThisNameIsTooLong', color: 'caramel' });
    assert.equal((await coll.next((m) => m.t === 'err')).code, 'bad');
    send(ws, { t: 'join', v: 1, id: 'valid-id-1', name: 'Ana', color: 'purple' });
    assert.equal((await coll.next((m) => m.t === 'err')).code, 'bad');
    send(ws, { t: 'move', x: 1, z: 2, ry: 0, moving: true }); // before join
    assert.equal((await coll.next((m) => m.t === 'err')).code, 'bad');

    const ok = await (async () => {
      send(ws, { t: 'join', v: 1, id: 'valid-id-1', name: '  Ana  ', color: 'mint' });
      return coll.next((m) => m.t === 'welcome', 2000, 'welcome after garbage');
    })();
    assert.equal(ok.t, 'welcome');
    assert.equal(ok.S.players['valid-id-1'].name, 'Ana', 'name is trimmed');
  } finally {
    await closeWs(ws);
  }

  // Oversized (> 4 KB) message: ws closes the socket, server survives.
  const big = await connect(port);
  const closed = new Promise((resolve) => big.once('close', resolve));
  big.send('x'.repeat(5000));
  await Promise.race([closed, sleep(2000)]);
  assert.equal(big.readyState, WebSocket.CLOSED);

  const { ws: ws2, msg } = await joinClient(port, { id: 'after-big-1' });
  assert.equal(msg.t, 'welcome');
  await closeWs(ws2);
});

test('wrong origin is rejected', async (t) => {
  const { port } = await startServer(t);
  await assert.rejects(() => connect(port, { origin: 'http://evil.example' }), 'evil origin rejected');
  const { ws, msg } = await joinClient(port, { id: 'player-one' });
  assert.equal(msg.t, 'welcome');
  await closeWs(ws);
});

test('static files: mime, gzip, etag, HEAD, methods, traversal, dotfiles', async (t) => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-web-'));
  const clientDir = path.join(base, 'client');
  const sharedDir = path.join(base, 'shared');
  await fs.mkdir(path.join(clientDir), { recursive: true });
  await fs.mkdir(sharedDir, { recursive: true });
  await fs.writeFile(path.join(clientDir, 'index.html'), '<h1>hi</h1>\n');
  await fs.writeFile(path.join(clientDir, 'app.js'), 'console.log("hello");\n');
  await fs.writeFile(path.join(clientDir, 'style.css'), 'body { color: red; }\n');
  await fs.writeFile(path.join(clientDir, '.hidden'), 'secret-client');
  await fs.writeFile(path.join(sharedDir, 'config.js'), 'export const answer = 42;\n');
  await fs.writeFile(path.join(sharedDir, '.secret'), 'secret-shared');

  const { port } = await startServer(t, { clientDir, sharedDir });

  const shared = await httpRequest(port, { path: '/shared/config.js' });
  assert.equal(shared.status, 200);
  assert.match(shared.headers['content-type'], /javascript/);
  assert.equal(shared.body.toString(), 'export const answer = 42;\n');

  const gz = await httpRequest(port, { path: '/app.js', headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(gz.status, 200);
  assert.equal(gz.headers['content-encoding'], 'gzip');
  assert.equal(zlib.gunzipSync(gz.body).toString(), 'console.log("hello");\n');
  assert.ok(gz.headers.etag);
  assert.equal(gz.headers['cache-control'], 'no-cache');

  const plain = await httpRequest(port, { path: '/app.js' });
  assert.equal(plain.status, 200);
  assert.equal(plain.headers['content-encoding'], undefined);
  assert.equal(plain.body.toString(), 'console.log("hello");\n');

  const reval = await httpRequest(port, { path: '/app.js', headers: { 'If-None-Match': gz.headers.etag } });
  assert.equal(reval.status, 304);

  const head = await httpRequest(port, { method: 'HEAD', path: '/style.css' });
  assert.equal(head.status, 200);
  assert.equal(head.body.length, 0);
  assert.equal(Number(head.headers['content-length']), 'body { color: red; }\n'.length);

  const post = await httpRequest(port, { method: 'POST', path: '/app.js' });
  assert.equal(post.status, 405);

  for (const p of [
    '/../shared/config.js',
    '/%2e%2e/shared/config.js',
    '/%252e%252e%252fshared%252fconfig.js',
    '/..%2fshared%2fconfig.js',
    '/shared/../client/app.js',
    '/shared/%2e%2e/%2e%2e/client/app.js',
    '/.hidden',
    '/shared/.secret',
    '/.git/config',
    '/nope.js',
  ]) {
    const r = await httpRequest(port, { path: p });
    assert.equal(r.status, 404, p);
    assert.doesNotMatch(r.body.toString(), /secret|answer = 42|hello/);
  }
});

test('save and restart keeps progress', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-save-'));
  const first = await startServer(t, { dataDir });
  let client;
  try {
    client = await joinClient(first.port, { id: 'player-one' });
    assert.equal(client.msg.t, 'welcome');
    send(client.ws, { t: 'buy', id: 'shoes' });
    await client.coll.waitFor((m) => m.ev.some((e) => e.e === 'upgrade' && e.id === 'shoes'), 3000, 'upgrade snap');
    await client.coll.waitFor((m) => m.ev.some((e) => e.e === 'unlock'), 3000, 'unlock snap');
  } finally {
    if (client) await closeWs(client.ws);
    await first.srv.close();
  }

  const second = await startServer(t, { dataDir });
  const c2 = await joinClient(second.port, { id: 'player-two' });
  try {
    assert.equal(c2.msg.t, 'welcome');
    assert.equal(c2.msg.away, 0);
    assert.equal(c2.msg.S.wallet, 50);
    assert.equal(c2.msg.S.upgrades.shoes, 1);
    assert.equal(c2.msg.S.unlocked.tree2, true);
    assert.ok(c2.msg.S.time >= 0.5);
  } finally {
    await closeWs(c2.ws);
  }
});

test('corrupt save falls back to backup and is kept aside', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-corrupt-'));
  await fs.writeFile(path.join(dataDir, 'save.json'), 'not json {{{');
  await fs.writeFile(path.join(dataDir, 'save.bak.json'), JSON.stringify({
    version: 1,
    savedAt: Date.now() - 1000,
    state: { wallet: 777, earned: 777, unlocked: { tree2: true }, pads: {}, upgrades: { shoes: 2 }, machines: {}, piles: {}, time: 42, done: false },
  }));

  const { port } = await startServer(t, { dataDir });
  const c = await joinClient(port, { id: 'player-one' });
  try {
    assert.equal(c.msg.t, 'welcome');
    assert.equal(c.msg.S.wallet, 777);
    assert.equal(c.msg.S.time, 42);
    assert.equal(c.msg.S.upgrades.shoes, 2);
  } finally {
    await closeWs(c.ws);
  }
  const files = await fs.readdir(dataDir);
  const aside = files.filter((f) => /^save\.corrupt-.*\.json$/.test(f));
  assert.equal(aside.length, 1, `expected one corrupt aside file, got ${files.join(',')}`);
  assert.equal(await fs.readFile(path.join(dataDir, aside[0]), 'utf8'), 'not json {{{');
});

test('interrupted write (partial temp file) leaves the old save intact', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-interrupt-'));
  const first = await startServer(t, { dataDir });
  let client;
  try {
    client = await joinClient(first.port, { id: 'player-one' });
    send(client.ws, { t: 'buy', id: 'shoes' });
    await client.coll.waitFor((m) => m.ev.some((e) => e.e === 'upgrade'), 3000, 'upgrade snap');
  } finally {
    if (client) await closeWs(client.ws);
    await first.srv.close();
  }
  const savedBefore = await fs.readFile(path.join(dataDir, 'save.json'), 'utf8');
  assert.equal(JSON.parse(savedBefore).state.wallet, 50);

  // Simulate a crash mid-write: a half-written temp file, never renamed.
  await fs.writeFile(path.join(dataDir, 'save.json.tmp-999-1'), '{"version":1,"saved');

  const second = await startServer(t, { dataDir });
  const c2 = await joinClient(second.port, { id: 'player-two' });
  try {
    assert.equal(c2.msg.t, 'welcome');
    assert.equal(c2.msg.S.wallet, 50, 'old save still loads');
    assert.equal(c2.msg.S.upgrades.shoes, 1);
  } finally {
    await closeWs(c2.ws);
  }
  assert.equal(await fs.readFile(path.join(dataDir, 'save.json'), 'utf8'), savedBefore);
});

test('away coins are given once after 60s empty', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-away-'));
  await fs.writeFile(path.join(dataDir, 'save.json'), JSON.stringify({
    version: 1,
    savedAt: Date.now() - 120_000,
    state: { wallet: 100, earned: 100, unlocked: {}, pads: {}, upgrades: {}, machines: {}, piles: {}, time: 0, done: false },
  }));
  const { port } = await startServer(t, { dataDir });

  const p1 = await joinClient(port, { id: 'player-one' });
  try {
    assert.equal(p1.msg.away, 7);
    assert.equal(p1.msg.S.wallet, 107);
    assert.equal(p1.msg.S.earned, 107);
    const p2 = await joinClient(port, { id: 'player-two' });
    try {
      assert.equal(p2.msg.away, 0, 'second player while someone is playing gets none');
      await closeWs(p2.ws);
    } catch { /* closed below */ }
  } finally {
    await closeWs(p1.ws);
  }
  // Nobody connected for a moment only (< 60s): no away coins again.
  const p3 = await joinClient(port, { id: 'player-three' });
  try {
    assert.equal(p3.msg.away, 0);
    assert.equal(p3.msg.S.wallet, 107);
  } finally {
    await closeWs(p3.ws);
  }
});

test('simulation pauses while nobody is connected', async (t) => {
  const { port } = await startServer(t);
  const c1 = await joinClient(port, { id: 'player-one' });
  let lastTime = 0;
  try {
    const snap = await c1.coll.next((m) => m.t === 'snap', 3000, 'snap');
    lastTime = snap.S.time;
    const later = await c1.coll.next((m) => m.t === 'snap' && m.S.time > lastTime, 3000, 'later snap');
    lastTime = later.S.time;
    assert.ok(lastTime > 0);
  } finally {
    await closeWs(c1.ws);
  }
  await sleep(400);
  const c2 = await joinClient(port, { id: 'player-two' });
  try {
    assert.ok(Math.abs(c2.msg.S.time - lastTime) < 0.3, `time paused: ${lastTime} -> ${c2.msg.S.time}`);
  } finally {
    await closeWs(c2.ws);
  }
});

test('server.js entry wires sim, signals, default port and host', async () => {
  const src = await fs.readFile(new URL('../server/server.js', import.meta.url), 'utf8');
  assert.match(src, /from '\.\.\/shared\/sim\.js'/);
  assert.match(src, /SIGINT/);
  assert.match(src, /SIGTERM/);
  assert.match(src, /8377/);
  assert.match(src, /0\.0\.0\.0/);
});

test('SIGTERM saves (child process)', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-sigterm-'));
  const childPath = path.join(dir, 'child.mjs');
  const appUrl = new URL('../server/app.js', import.meta.url).href;
  // Compact fake sim for the child process (same API, fewer details).
  const childSource = `
import { createGameServer } from ${JSON.stringify(appUrl)};
const sim = {
  createState(saved) {
    return { time: saved?.time ?? 0, wallet: saved?.wallet ?? 100, earned: saved?.earned ?? 100,
      unlocked: { ...(saved?.unlocked || {}) }, pads: {}, upgrades: { ...(saved?.upgrades || {}) },
      players: {}, helpers: [], guests: [], sources: {}, machines: {}, piles: {}, done: false };
  },
  addPlayer(S, p) { S.players[p.id] = { id: p.id, name: p.name, color: p.color, x: 0, z: -4, ry: 0, moving: false, carry: [], emote: null }; },
  removePlayer(S, id) { delete S.players[id]; },
  movePlayer(S, id, m) { Object.assign(S.players[id] || {}, m); },
  buyUpgrade(S, id) { if (S.wallet < 50) return false; S.wallet -= 50; S.upgrades[id] = (S.upgrades[id] || 0) + 1; return true; },
  dropCarry(S, id) { if (S.players[id]) S.players[id].carry = []; },
  emote() {},
  step(S, dt) { S.time += dt; return []; },
  serialize(S) { return { wallet: S.wallet, earned: S.earned, unlocked: S.unlocked, pads: S.pads, upgrades: S.upgrades, machines: S.machines, piles: S.piles, time: S.time, done: S.done }; },
  view(S) { return S; },
  awayCoins() { return 0; },
};
const srv = await createGameServer({ port: 0, host: '127.0.0.1', dataDir: ${JSON.stringify(dir)}, sim });
console.log('PORT=' + srv.port);
process.on('SIGTERM', async () => { await srv.close(); process.exit(0); });
process.on('SIGINT', async () => { await srv.close(); process.exit(0); });
`;
  await fs.writeFile(childPath, childSource);

  const child = spawn(process.execPath, [childPath], { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('child did not print PORT; stderr: ' + stderr)), 5000);
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d;
      const m = buf.match(/PORT=(\d+)/);
      if (m) { clearTimeout(timer); resolve(Number(m[1])); }
    });
    child.once('exit', (code) => reject(new Error(`child exited early ${code}; stderr: ${stderr}`)));
  });

  const client = await joinClient(port, { id: 'player-one' });
  assert.equal(client.msg.t, 'welcome');
  send(client.ws, { t: 'buy', id: 'shoes' });
  await sleep(200);
  child.kill('SIGTERM');
  const exit = await new Promise((resolve) => child.once('exit', (code, signal) => resolve({ code, signal })));
  assert.equal(exit.code, 0, `child should exit 0 on SIGTERM, got ${exit}; stderr: ${stderr}`);
  await closeWs(client.ws).catch(() => {});

  const saved = JSON.parse(await fs.readFile(path.join(dir, 'save.json'), 'utf8'));
  assert.equal(saved.version, 1);
  assert.equal(saved.state.wallet, 50, 'SIGTERM save kept the purchase');
  assert.equal(saved.state.upgrades.shoes, 1);
});
