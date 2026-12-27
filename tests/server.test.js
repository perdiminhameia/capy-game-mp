import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PROTOCOL } from '../shared/config.js';
import * as realFs from 'node:fs/promises';
import { createGameServer } from '../server/app.js';
import { WebSocket } from '../vendor/ws/wrapper.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Every wait on a close() or child exit goes through this: a regression
// fails within a few seconds instead of hanging the whole run.
const withTimeout = (promise, ms, label = 'operation') =>
  Promise.race([
    promise,
    sleep(ms).then(() => { throw new Error(`timed out after ${ms}ms waiting for ${label}`); }),
  ]);
const killChild = (child) => {
  if (child && child.exitCode === null && child.signalCode === null) {
    try { child.kill('SIGKILL'); } catch {}
  }
};

// ---------------------------------------------------------------------------
// Fake sim (SPEC API), with test controls via sim.__control / sim.__state.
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

function createFakeSim(opts = {}) {
  const buyCost = opts.buyCost ?? 50;
  const unlockAt = opts.unlockAt === undefined ? 0.5 : opts.unlockAt; // null disables the auto-unlock
  const queueJoin = opts.queueJoin ?? true;
  const throwOnWallet = opts.throwOnWallet ?? null;
  const sim = {
    __control: { throwView: false, throwStep: false },
    __state: { steps: 0 },
    createState(saved) {
      if (throwOnWallet !== null && saved?.wallet === throwOnWallet) throw new Error('bad saved state');
      return {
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
    },
    addPlayer(S, { id, name, color }) {
      S.players[id] = { id, name, color, x: 0, z: -4, ry: 0, moving: false, carry: [], emote: null };
      if (queueJoin) S._pending.push({ e: 'join', pid: id, name, x: 0, z: -4 });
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
      if (S.wallet < buyCost) return false;
      S.wallet -= buyCost;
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
      if (sim.__control.throwStep) throw new Error('boom step');
      sim.__state.steps += 1;
      S.time += dt;
      const evs = S._pending.splice(0, S._pending.length);
      if (opts.stepEvents) evs.push({ e: 'tick', n: sim.__state.steps });
      if (unlockAt !== null && !S.unlocked.tree2 && S.time >= unlockAt) {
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
    view(S) {
      if (sim.__control.throwView) throw new Error('boom view');
      const v = viewOf(S);
      if (opts.largeView) v.blob = 'x'.repeat(100000);
      return v;
    },
    awayCoins(S, seconds) {
      // Deliberately pays below 60s: only the server's >=60s gate can make
      // the threshold tests pass.
      return seconds > 0 ? 7 : 0;
    },
  };
  return sim;
}

function makeLogger() {
  const logs = [];
  return { logs, logger: { error: (...args) => logs.push(args.join(' ')) } };
}

async function writeEnvelope(dataDir, envelope) {
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(path.join(dataDir, 'save.json'), JSON.stringify(envelope));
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

async function joinClient(port, { id, name = 'Ana', color = 'caramel', v = PROTOCOL } = {}) {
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

async function startServer(t, { dataDir, clientDir, sharedDir, sim, now, mono, fs: injectedFs, logger } = {}) {
  const dir = dataDir ?? (await fs.mkdtemp(path.join(os.tmpdir(), 'capy-data-')));
  const opts = { port: 0, host: '127.0.0.1', dataDir: dir, sim: sim ?? createFakeSim() };
  if (clientDir) opts.clientDir = clientDir;
  if (sharedDir) opts.sharedDir = sharedDir;
  if (now) opts.now = now;
  if (mono) opts.mono = mono;
  if (injectedFs) opts.fs = injectedFs;
  if (logger) opts.logger = logger;
  const srv = await createGameServer(opts);
  t.after(async () => { try { await withTimeout(srv.close(), 3000, 'server close'); } catch {} });
  return { srv, dataDir: dir, port: srv.port };
}

async function expectSaveUnusable(dataDir, { fs: injectedFs, logger } = {}) {
  let srv;
  try {
    srv = await createGameServer({
      port: 0, host: '127.0.0.1', dataDir, sim: createFakeSim(),
      ...(injectedFs ? { fs: injectedFs } : {}),
      ...(logger ? { logger } : {}),
    });
  } catch (err) {
    assert.equal(err.code, 'SAVE_UNUSABLE', `expected SAVE_UNUSABLE, got ${err}`);
    return;
  }
  // Wrongly started: close it (bounded) so the test process can exit, then fail.
  try { await withTimeout(srv.close(), 3000, 'refusal cleanup close'); } catch {}
  assert.fail('expected createGameServer to refuse to start');
}

async function waitForSave(dataDir, pred, timeout = 3000, label = 'save condition') {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try {
      const parsed = JSON.parse(await fs.readFile(path.join(dataDir, 'save.json'), 'utf8'));
      if (pred(parsed)) return parsed;
    } catch {}
    await sleep(20);
  }
  throw new Error(`timed out waiting for ${label}`);
}

async function readSave(dataDir) {
  return JSON.parse(await fs.readFile(path.join(dataDir, 'save.json'), 'utf8'));
}

// ---------------------------------------------------------------------------
// Original behaviour
// ---------------------------------------------------------------------------

test('join / welcome / snap, ping, move, buy', async (t) => {
  const { port } = await startServer(t);
  const { ws, coll, msg } = await joinClient(port, { id: 'player-one' });
  try {
    assert.equal(msg.t, 'welcome');
    assert.equal(msg.v, PROTOCOL);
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
  await withTimeout(new Promise((resolve) => ws.once('close', resolve)), 3000, 'socket close');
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
    send(ws5, { t: 'join', v: PROTOCOL, id: 'player-5', name: 'Eve', color: 'sky' });
    assert.deepEqual(await coll5.next((m) => m.t === 'err'), { t: 'err', code: 'full' });
    await withTimeout(new Promise((resolve) => ws5.once('close', resolve)), 3000, 'socket close');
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
    await withTimeout(new Promise((resolve) => first.ws.once('close', resolve)), 3000, 'socket close');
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
    send(ws, { t: 'join', v: PROTOCOL, id: 'short', name: 'Ana', color: 'caramel' });
    assert.equal((await coll.next((m) => m.t === 'err')).code, 'bad');
    send(ws, { t: 'join', v: PROTOCOL, id: 'valid-id-1', name: 'ThisNameIsTooLong', color: 'caramel' });
    assert.equal((await coll.next((m) => m.t === 'err')).code, 'bad');
    send(ws, { t: 'join', v: PROTOCOL, id: 'valid-id-1', name: 'Ana', color: 'purple' });
    assert.equal((await coll.next((m) => m.t === 'err')).code, 'bad');
    send(ws, { t: 'move', x: 1, z: 2, ry: 0, moving: true });
    assert.equal((await coll.next((m) => m.t === 'err')).code, 'bad');
    send(ws, { t: 'join', v: PROTOCOL, id: 'valid-id-1', name: '  Ana  ', color: 'mint' });
    const ok = await coll.next((m) => m.t === 'welcome', 2000, 'welcome after garbage');
    assert.equal(ok.t, 'welcome');
    assert.equal(ok.S.players['valid-id-1'].name, 'Ana', 'name is trimmed');
    // Prototype-pollution style ids must be rejected for buy.
    send(ws, { t: 'buy', id: '__proto__' });
    assert.equal((await coll.next((m) => m.t === 'err')).code, 'bad');
  } finally {
    await closeWs(ws);
  }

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

test('static files: mime, gzip, etag, HEAD, methods, traversal, dotfiles, .webmanifest', async (t) => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-web-'));
  const clientDir = path.join(base, 'client');
  const sharedDir = path.join(base, 'shared');
  await fs.mkdir(clientDir, { recursive: true });
  await fs.mkdir(sharedDir, { recursive: true });
  await fs.writeFile(path.join(clientDir, 'index.html'), '<h1>hi</h1>\n');
  await fs.writeFile(path.join(clientDir, 'app.js'), 'console.log("hello");\n');
  await fs.writeFile(path.join(clientDir, 'style.css'), 'body { color: red; }\n');
  await fs.writeFile(path.join(clientDir, 'manifest.webmanifest'), '{"name":"Capybara Springs"}\n');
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

  const manifest = await httpRequest(port, { path: '/manifest.webmanifest', headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(manifest.status, 200);
  assert.equal(manifest.headers['content-type'], 'application/manifest+json');
  assert.equal(manifest.headers['content-encoding'], 'gzip');
  assert.equal(zlib.gunzipSync(manifest.body).toString(), '{"name":"Capybara Springs"}\n');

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
    '/../shared/config.js', '/%2e%2e/shared/config.js', '/%252e%252e%252fshared%252fconfig.js',
    '/..%2fshared%2fconfig.js', '/shared/../client/app.js', '/shared/%2e%2e/%2e%2e/client/app.js',
    '/.hidden', '/shared/.secret', '/.git/config', '/nope.js',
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
    await withTimeout(first.srv.close(), 3000, 'server close');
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
    version: 1, savedAt: Date.now() - 1000, emptySince: null,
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

test('both save files unreadable: new game, both kept aside', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-both-bad-'));
  const { logs, logger } = makeLogger();
  await fs.writeFile(path.join(dataDir, 'save.json'), 'garbage primary');
  await fs.writeFile(path.join(dataDir, 'save.bak.json'), 'garbage backup');
  const { port } = await startServer(t, { dataDir, logger });
  const c = await joinClient(port, { id: 'player-one' });
  try {
    assert.equal(c.msg.t, 'welcome');
    assert.equal(c.msg.S.wallet, 100, 'fresh game');
    assert.equal(c.msg.S.time, 0);
  } finally {
    await closeWs(c.ws);
  }
  const aside = (await fs.readdir(dataDir)).filter((f) => /^save\.corrupt-.*\.json$/.test(f));
  assert.equal(aside.length, 2, `both bad files kept aside: ${aside.join(',')}`);
  const contents = await Promise.all(aside.map((f) => fs.readFile(path.join(dataDir, f), 'utf8')));
  assert.deepEqual(contents.sort(), ['garbage backup', 'garbage primary']);
  assert.ok(logs.some((l) => l.includes('está estragado')), `expected unusable log: ${logs.join(' | ')}`);
});

test('createState throwing on saved state falls back to backup, then to new game', async (t) => {
  // Primary rejected by createState, backup loads.
  {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-cs-'));
    const { logs, logger } = makeLogger();
    await writeEnvelope(dataDir, {
      version: 1, savedAt: Date.now() - 1000, emptySince: null,
      state: { wallet: 777, earned: 777, unlocked: {}, pads: {}, upgrades: {}, machines: {}, piles: {}, time: 1, done: false },
    });
    await fs.writeFile(path.join(dataDir, 'save.bak.json'), JSON.stringify({
      version: 1, savedAt: Date.now() - 1000, emptySince: null,
      state: { wallet: 888, earned: 888, unlocked: {}, pads: {}, upgrades: {}, machines: {}, piles: {}, time: 2, done: false },
    }));
    const { port } = await startServer(t, { dataDir, sim: createFakeSim({ throwOnWallet: 777 }), logger });
    const c = await joinClient(port, { id: 'player-one' });
    try {
      assert.equal(c.msg.S.wallet, 888, 'backup used after createState threw for primary');
    } finally {
      await closeWs(c.ws);
    }
    const aside = (await fs.readdir(dataDir)).filter((f) => /^save\.corrupt-.*\.json$/.test(f));
    assert.equal(aside.length, 1);
    assert.equal(JSON.parse(await fs.readFile(path.join(dataDir, aside[0]), 'utf8')).state.wallet, 777);
    assert.ok(logs.some((l) => l.includes('não consegui abrir o progresso')), `expected createState log: ${logs.join(' | ')}`);
  }
  // Both rejected by createState -> fresh game, no file overwritten silently.
  {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-cs2-'));
    await writeEnvelope(dataDir, {
      version: 1, savedAt: Date.now() - 1000, emptySince: null,
      state: { wallet: 777, earned: 777, unlocked: {}, pads: {}, upgrades: {}, machines: {}, piles: {}, time: 1, done: false },
    });
    const { port } = await startServer(t, { dataDir, sim: createFakeSim({ throwOnWallet: 777 }) });
    const c = await joinClient(port, { id: 'player-one' });
    try {
      assert.equal(c.msg.S.wallet, 100, 'fresh game after createState threw');
      await assert.rejects(fs.access(path.join(dataDir, 'save.json')), 'no new save written over the rejected file yet');
    } finally {
      await closeWs(c.ws);
    }
    const aside = (await fs.readdir(dataDir)).filter((f) => /^save\.corrupt-.*\.json$/.test(f));
    assert.equal(aside.length, 1);
  }
});

test('interrupted write (partial temp file) leaves the old save intact and is cleaned up', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-interrupt-'));
  const first = await startServer(t, { dataDir });
  let client;
  try {
    client = await joinClient(first.port, { id: 'player-one' });
    send(client.ws, { t: 'buy', id: 'shoes' });
    await client.coll.waitFor((m) => m.ev.some((e) => e.e === 'upgrade'), 3000, 'upgrade snap');
  } finally {
    if (client) await closeWs(client.ws);
    await withTimeout(first.srv.close(), 3000, 'server close');
  }
  const savedBefore = await fs.readFile(path.join(dataDir, 'save.json'), 'utf8');
  assert.equal(JSON.parse(savedBefore).state.wallet, 50);
  await fs.writeFile(path.join(dataDir, 'save.json.tmp-999-1'), '{"version":1,"saved');

  const second = await startServer(t, { dataDir });
  const c2 = await joinClient(second.port, { id: 'player-two' });
  try {
    assert.equal(c2.msg.S.wallet, 50, 'old save still loads');
    assert.equal(c2.msg.S.upgrades.shoes, 1);
  } finally {
    await closeWs(c2.ws);
    await withTimeout(second.srv.close(), 3000, 'server close');
  }
  const after = JSON.parse(await fs.readFile(path.join(dataDir, 'save.json'), 'utf8'));
  assert.equal(after.state.wallet, 50);
  assert.equal(after.state.upgrades.shoes, 1);
  assert.ok(!(await fs.readdir(dataDir)).some((f) => f.startsWith('save.json.tmp-')), 'stale temp file removed at startup');
});

test('away coins are given once after 60s empty (no swallowed assertions)', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-away-'));
  await writeEnvelope(dataDir, {
    version: 1, savedAt: Date.now() - 120_000, emptySince: Date.now() - 120_000,
    state: { wallet: 100, earned: 100, unlocked: {}, pads: {}, upgrades: {}, machines: {}, piles: {}, time: 0, done: false },
  });
  const { port } = await startServer(t, { dataDir });

  const p1 = await joinClient(port, { id: 'player-one' });
  assert.equal(p1.msg.away, 7);
  assert.equal(p1.msg.S.wallet, 107);
  assert.equal(p1.msg.S.earned, 107);
  const p2 = await joinClient(port, { id: 'player-two' });
  assert.equal(p2.msg.away, 0, 'second player while someone is playing gets none');
  await closeWs(p2.ws);
  await closeWs(p1.ws);
  const p3 = await joinClient(port, { id: 'player-three' });
  assert.equal(p3.msg.away, 0);
  assert.equal(p3.msg.S.wallet, 107);
  await closeWs(p3.ws);
});

test('away threshold: 59s -> 0, 61s -> coins; emptySince wins over savedAt; backwards clock -> 0', async (t) => {
  const T = 1_700_000_000_000;
  const cases = [
    { label: '59s', savedAt: T - 59_000, emptySince: T - 59_000, away: 0, wallet: 100 },
    { label: '61s', savedAt: T - 61_000, emptySince: T - 61_000, away: 7, wallet: 107 },
    { label: 'emptySince old, savedAt recent', savedAt: T - 1_000, emptySince: T - 120_000, away: 7, wallet: 107 },
    { label: 'emptySince null, savedAt old (uses savedAt)', savedAt: T - 120_000, emptySince: null, away: 7, wallet: 107 },
    { label: 'backwards clock', savedAt: T + 60_000, emptySince: T + 60_000, away: 0, wallet: 100 },
  ];
  for (const c of cases) {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-away-th-'));
    await writeEnvelope(dataDir, {
      version: 1, savedAt: c.savedAt, emptySince: c.emptySince,
      state: { wallet: 100, earned: 100, unlocked: {}, pads: {}, upgrades: {}, machines: {}, piles: {}, time: 0, done: false },
    });
    const { port } = await startServer(t, { dataDir, now: () => T });
    const p = await joinClient(port, { id: 'player-one' });
    assert.equal(p.msg.away, c.away, c.label);
    assert.equal(p.msg.S.wallet, c.wallet, c.label);
    await closeWs(p.ws);
  }
});

test('absence across restart is preserved through shutdown (emptySince)', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-away-restart-'));
  let nowMs = 1_700_000_000_000;
  const first = await startServer(t, { dataDir, now: () => nowMs, sim: createFakeSim({ unlockAt: null }) });
  const c1 = await joinClient(first.port, { id: 'player-one' });
  await closeWs(c1.ws);
  // Wait for the leave save.
  const leaveSave = await waitForSave(dataDir, (p) => p.emptySince === nowMs && p.savedAt === nowMs, 3000, 'leave save with emptySince');
  // Shut down much later, with nothing changed: the file must not be rewritten.
  nowMs += 7_200_000; // 2 hours later
  await withTimeout(first.srv.close(), 3000, 'server close');
  const afterClose = await readSave(dataDir);
  assert.equal(afterClose.savedAt, leaveSave.savedAt, 'close with no changes must not rewrite savedAt');
  assert.equal(afterClose.emptySince, leaveSave.emptySince, 'close with no changes must not lose emptySince');

  const second = await startServer(t, { dataDir, now: () => nowMs });
  const c2 = await joinClient(second.port, { id: 'player-two' });
  assert.equal(c2.msg.away, 7, '2h absence across restart pays out');
  assert.equal(c2.msg.S.wallet, 107);
  // Consumed coins are persisted at once, without leaving.
  const persisted = await waitForSave(dataDir, (p) => p.state.wallet === 107 && p.emptySince === null, 3000, 'away coins persisted immediately');
  assert.equal(persisted.state.earned, 107);
  await closeWs(c2.ws);
});

test('crash right after away coins given does not pay twice', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-away-crash-'));
  const T = 1_700_000_000_000;
  await writeEnvelope(dataDir, {
    version: 1, savedAt: T - 120_000, emptySince: T - 120_000,
    state: { wallet: 100, earned: 100, unlocked: {}, pads: {}, upgrades: {}, machines: {}, piles: {}, time: 0, done: false },
  });
  const first = await startServer(t, { dataDir, now: () => T, sim: createFakeSim({ unlockAt: null }) });
  const c1 = await joinClient(first.port, { id: 'player-one' });
  assert.equal(c1.msg.away, 7);
  assert.equal(c1.msg.S.wallet, 107);
  // The immediate save must land before any "crash": savedAt = T, emptySince null.
  await waitForSave(dataDir, (p) => p.state.wallet === 107 && p.savedAt === T && p.emptySince === null, 3000, 'immediate away save');
  // Simulate a crash: abandon the first server (no close) and restart
  // 30s later (in injected time). The persisted savedAt gates a second payout.
  const second = await startServer(t, { dataDir, now: () => T + 30_000, sim: createFakeSim({ unlockAt: null }) });
  const c2 = await joinClient(second.port, { id: 'player-two' });
  assert.equal(c2.msg.away, 0, 'no double payment on immediate restart');
  assert.equal(c2.msg.S.wallet, 107);
  await closeWs(c2.ws);
  await closeWs(c1.ws);
});

test('join ids that are keys of Object.prototype are refused', async (t) => {
  const { port } = await startServer(t);
  const ws = await connect(port);
  const coll = makeCollector(ws);
  try {
    for (const id of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) {
      send(ws, { t: 'join', v: PROTOCOL, id, name: 'Ana', color: 'caramel' });
      assert.equal((await coll.next((m) => m.t === 'err')).code, 'bad', id);
    }
    send(ws, { t: 'join', v: PROTOCOL, id: 'valid-player', name: 'Ana', color: 'caramel' });
    assert.equal((await coll.next((m) => m.t === 'welcome')).t, 'welcome');
  } finally {
    await closeWs(ws);
  }
});

test('view() throwing during join undoes the join and closes the socket', async (t) => {
  const sim = createFakeSim();
  const { port } = await startServer(t, { sim });
  sim.__control.throwView = true;
  const ws = await connect(port);
  send(ws, { t: 'join', v: PROTOCOL, id: 'player-one', name: 'Ana', color: 'caramel' });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('socket not closed after view failure on join')), 2000);
    ws.once('close', () => { clearTimeout(timer); resolve(); });
  });
  assert.equal(ws.readyState, WebSocket.CLOSED);
  sim.__control.throwView = false;
  const retry = await joinClient(port, { id: 'player-one' });
  assert.equal(retry.msg.t, 'welcome', 'client can retry cleanly');
  assert.ok(retry.msg.S.players['player-one']);
  await closeWs(retry.ws);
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

// ---------------------------------------------------------------------------
// Saving behaviour (each must fail if the behaviour is removed)
// ---------------------------------------------------------------------------

test('save on upgrade: file appears on disk without leaving or closing', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-save-upg-'));
  const { port } = await startServer(t, { dataDir });
  const c = await joinClient(port, { id: 'player-one' });
  send(c.ws, { t: 'buy', id: 'shoes' });
  const saved = await waitForSave(dataDir, (p) => p.state.upgrades?.shoes === 1 && p.state.wallet === 50, 3000, 'upgrade save');
  assert.equal(saved.version, 1);
  assert.ok(Number.isFinite(saved.savedAt));
  assert.equal(saved.emptySince, null, 'playing: emptySince null');
  await closeWs(c.ws);
});

test('save on unlock: file appears on disk without leaving or closing', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-save-unlock-'));
  const { port } = await startServer(t, { dataDir });
  const c = await joinClient(port, { id: 'player-one' });
  const saved = await waitForSave(dataDir, (p) => p.state.unlocked?.tree2 === true, 3000, 'unlock save');
  assert.equal(saved.version, 1);
  await closeWs(c.ws);
});

test('save when the last player leaves (without closing the server)', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-save-leave-'));
  const { port } = await startServer(t, { dataDir });
  const c = await joinClient(port, { id: 'player-one' });
  send(c.ws, { t: 'buy', id: 'shoes' });
  await c.coll.waitFor((m) => m.ev.some((e) => e.e === 'upgrade'), 3000, 'upgrade snap');
  await closeWs(c.ws);
  const saved = await waitForSave(dataDir, (p) => p.state.wallet === 50 && Number.isFinite(p.emptySince), 3000, 'leave save');
  assert.ok(Number.isFinite(saved.emptySince), 'leave records emptySince');
});

test('backup rotation: second save keeps the first save as save.bak.json', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-rotate-'));
  const { port } = await startServer(t, { dataDir, sim: createFakeSim({ buyCost: 10, unlockAt: null }) });
  const c = await joinClient(port, { id: 'player-one' });
  try {
    send(c.ws, { t: 'buy', id: 'shoes' });
    await waitForSave(dataDir, (p) => p.state.wallet === 90, 3000, 'first save');
    send(c.ws, { t: 'buy', id: 'basket' });
    await waitForSave(dataDir, (p) => p.state.wallet === 80, 3000, 'second save');
    const bak = JSON.parse(await fs.readFile(path.join(dataDir, 'save.bak.json'), 'utf8'));
    assert.equal(bak.state.wallet, 90, 'backup holds the previous save');
    assert.equal((await readSave(dataDir)).state.wallet, 80);
  } finally {
    await closeWs(c.ws);
  }
});

test('periodic save: no file before 10s of mono time, file after', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-periodic-'));
  let monoMs = 0;
  const { port } = await startServer(t, { dataDir, sim: createFakeSim({ unlockAt: null }), mono: () => monoMs });
  const c = await joinClient(port, { id: 'player-one' });
  try {
    monoMs += 5_000;
    await sleep(100);
    await assert.rejects(fs.access(path.join(dataDir, 'save.json')), 'no periodic save before 10s');
    monoMs += 6_000;
    await waitForSave(dataDir, (p) => p.version === 1, 3000, 'periodic save at 11s');
  } finally {
    await closeWs(c.ws);
  }
});

test('atomic write: a failed write leaves the old save intact and removes the temp file', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-atomic-'));
  const { logs, logger } = makeLogger();
  await writeEnvelope(dataDir, {
    version: 1, savedAt: Date.now() - 1000, emptySince: null,
    state: { wallet: 999, earned: 999, unlocked: {}, pads: {}, upgrades: {}, machines: {}, piles: {}, time: 0, done: false },
  });
  let tmpWrites = 0;
  const wrapped = { ...realFs };
  wrapped.open = async (...args) => {
    const h = await realFs.open(...args);
    if (typeof args[0] === 'string' && args[0].includes('save.json.tmp-')) {
      const orig = h.writeFile.bind(h);
      h.writeFile = async (...a) => {
        tmpWrites += 1;
        if (tmpWrites === 1) throw new Error('disk boom');
        return orig(...a);
      };
    }
    return h;
  };
  const started = await startServer(t, { dataDir, fs: wrapped, logger });
  const c = await joinClient(started.port, { id: 'player-one' });
  send(c.ws, { t: 'buy', id: 'shoes' });
  await c.coll.waitFor((m) => m.ev.some((e) => e.e === 'upgrade'), 3000, 'upgrade snap (save attempt runs in tick)');
  await sleep(100);
  assert.equal((await readSave(dataDir)).state.wallet, 999, 'old save untouched by failed write');
  assert.ok(!(await fs.readdir(dataDir)).some((f) => f.startsWith('save.json.tmp-')), 'temp file removed after failed write');
  assert.ok(logs.some((l) => l.includes('não consegui salvar')), `failed save logged: ${logs.join(' | ')}`);
  await closeWs(c.ws);
  await withTimeout(started.srv.close(), 3000, 'server close'); // retries and succeeds
  assert.equal((await readSave(dataDir)).state.wallet, 949, '999 - 50 purchase, failed write never landed');
});

test('non-overlapping writes: delayed sync, close during a save stays serial', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-serial-'));
  const state = { active: 0, maxActive: 0 };
  const wrapped = { ...realFs };
  wrapped.open = async (...args) => {
    const h = await realFs.open(...args);
    if (typeof args[0] === 'string' && args[0].includes('save.json.tmp-')) {
      state.active += 1;
      state.maxActive = Math.max(state.maxActive, state.active);
      const origSync = h.sync.bind(h);
      const origClose = h.close.bind(h);
      let closed = false;
      h.sync = async () => { await sleep(100); return origSync(); };
      h.close = async () => { if (!closed) { closed = true; state.active -= 1; } return origClose(); };
    }
    return h;
  };
  const started = await startServer(t, { dataDir, fs: wrapped });
  const c = await joinClient(started.port, { id: 'player-one' });
  send(c.ws, { t: 'buy', id: 'shoes' });
  await c.coll.waitFor((m) => m.ev.some((e) => e.e === 'upgrade'), 3000, 'upgrade snap (save in flight)');
  const closing = withTimeout(started.srv.close(), 3000, 'server close'); // save first, while first write is delayed
  await sleep(20);
  assert.equal(state.maxActive, 1, 'no two temp writes at once');
  await closing;
  assert.equal(state.maxActive, 1);
  assert.equal((await readSave(dataDir)).state.wallet, 50);
});

test('shutdown retries a failing save, then succeeds; always-failing save makes close reject', async (t) => {
  // Fails twice, then succeeds: close must retry.
  {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-retry-'));
    const { logs, logger } = makeLogger();
    let writes = 0;
    const wrapped = { ...realFs };
    wrapped.open = async (...args) => {
      const h = await realFs.open(...args);
      if (typeof args[0] === 'string' && args[0].includes('save.json.tmp-')) {
        const orig = h.writeFile.bind(h);
        h.writeFile = async (...a) => {
          writes += 1;
          if (writes <= 2) throw new Error('transient');
          return orig(...a);
        };
      }
      return h;
    };
    const started = await startServer(t, { dataDir, fs: wrapped, logger });
    const c = await joinClient(started.port, { id: 'player-one' });
    send(c.ws, { t: 'buy', id: 'shoes' });
    await closeWs(c.ws);
    await withTimeout(started.srv.close(), 3000, 'server close');
    assert.equal((await readSave(dataDir)).state.wallet, 50, 'retried save eventually written');
    assert.ok(logs.some((l) => l.includes('não consegui salvar')), `retry logged: ${logs.join(' | ')}`);
  }
  // Always fails: close rejects (server.js exits 1), old save untouched.
  {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-retry2-'));
    await writeEnvelope(dataDir, {
      version: 1, savedAt: Date.now() - 1000, emptySince: null,
      state: { wallet: 321, earned: 321, unlocked: {}, pads: {}, upgrades: {}, machines: {}, piles: {}, time: 0, done: false },
    });
    const wrapped = { ...realFs };
    wrapped.open = async (...args) => {
      const h = await realFs.open(...args);
      if (typeof args[0] === 'string' && args[0].includes('save.json.tmp-')) {
        h.writeFile = async () => { throw new Error('always broken'); };
      }
      return h;
    };
    const started = await startServer(t, { dataDir, fs: wrapped });
    const c = await joinClient(started.port, { id: 'player-one' });
    send(c.ws, { t: 'buy', id: 'shoes' });
    await closeWs(c.ws);
    await assert.rejects(withTimeout(started.srv.close(), 3000, 'server close'), 'close rejects when the final save fails');
    assert.equal((await readSave(dataDir)).state.wallet, 321, 'old save preserved');
  }
});

test('move-aside rename failure falls back to a copy; total failure saves under a different name', async (t) => {
  // Rename fails for aside files only: copy preserves the bad file.
  {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-aside-copy-'));
    const { logs, logger } = makeLogger();
    await fs.writeFile(path.join(dataDir, 'save.json'), 'bad primary');
    await fs.writeFile(path.join(dataDir, 'save.bak.json'), JSON.stringify({
      version: 1, savedAt: Date.now() - 1000, emptySince: null,
      state: { wallet: 555, earned: 555, unlocked: {}, pads: {}, upgrades: {}, machines: {}, piles: {}, time: 3, done: false },
    }));
    const wrapped = { ...realFs };
    wrapped.rename = async (from, to) => {
      if (typeof to === 'string' && to.includes('save.corrupt-')) throw new Error('rename blocked');
      return realFs.rename(from, to);
    };
    const started = await startServer(t, { dataDir, fs: wrapped, logger });
    const c = await joinClient(started.port, { id: 'player-one' });
    assert.equal(c.msg.S.wallet, 555, 'good backup still used');
    await closeWs(c.ws);
    const aside = (await fs.readdir(dataDir)).filter((f) => /^save\.corrupt-.*\.json$/.test(f));
    assert.equal(aside.length, 1);
    assert.equal(await fs.readFile(path.join(dataDir, aside[0]), 'utf8'), 'bad primary');
    assert.ok(logs.some((l) => l.includes('copiei o arquivo estragado')), `copy fallback logged: ${logs.join(' | ')}`);
    await withTimeout(started.srv.close(), 3000, 'server close');
  }
  // Rename and copy both fail: refuse to start, leaving all files untouched.
  {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-aside-fail-'));
    const { logs, logger } = makeLogger();
    const backupText = JSON.stringify({
      version: 1, savedAt: Date.now() - 1000, emptySince: null,
      state: { wallet: 555, earned: 555, unlocked: {}, pads: {}, upgrades: {}, machines: {}, piles: {}, time: 3, done: false },
    });
    await fs.writeFile(path.join(dataDir, 'save.json'), 'bad primary');
    await fs.writeFile(path.join(dataDir, 'save.bak.json'), backupText);
    const wrapped = { ...realFs };
    wrapped.rename = async (from, to) => {
      if (typeof to === 'string' && to.includes('save.corrupt-')) throw new Error('rename blocked');
      return realFs.rename(from, to);
    };
    wrapped.copyFile = async (from, to) => {
      if (typeof to === 'string' && to.includes('save.corrupt-')) throw new Error('copy blocked');
      return realFs.copyFile(from, to);
    };
    await expectSaveUnusable(dataDir, { fs: wrapped, logger });
    assert.equal(await fs.readFile(path.join(dataDir, 'save.json'), 'utf8'), 'bad primary', 'unreadable file untouched');
    assert.equal(await fs.readFile(path.join(dataDir, 'save.bak.json'), 'utf8'), backupText, 'good backup untouched');
    assert.deepEqual((await fs.readdir(dataDir)).sort(), ['save.bak.json', 'save.json'], 'no fallback/aside files created');
    assert.ok(logs.some((l) => l.includes('está estragado')), `unusable logged: ${logs.join(' | ')}`);
  }
  // Copied but not removable and not writable over: refuse too.
  {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-aside-copy-unwritable-'));
    await fs.writeFile(path.join(dataDir, 'save.json'), 'bad primary');
    await fs.writeFile(path.join(dataDir, 'save.bak.json'), JSON.stringify({
      version: 1, savedAt: Date.now() - 1000, emptySince: null,
      state: { wallet: 555, earned: 555, unlocked: {}, pads: {}, upgrades: {}, machines: {}, piles: {}, time: 3, done: false },
    }));
    const wrapped = { ...realFs };
    wrapped.rename = async (from, to) => {
      if (typeof to === 'string' && to.includes('save.corrupt-')) throw new Error('rename blocked');
      return realFs.rename(from, to);
    };
    wrapped.unlink = async (file) => {
      if (typeof file === 'string' && file.endsWith('save.json')) throw new Error('unlink blocked');
      return realFs.unlink(file);
    };
    wrapped.open = async (...args) => {
      if (typeof args[0] === 'string' && args[0].endsWith('save.json') && args[1] === 'r+') throw new Error('not writable');
      return realFs.open(...args);
    };
    await expectSaveUnusable(dataDir, { fs: wrapped });
    assert.equal(await fs.readFile(path.join(dataDir, 'save.json'), 'utf8'), 'bad primary');
    assert.deepEqual((await fs.readdir(dataDir)).sort(), ['save.bak.json', 'save.json'], 'aside copy cleaned up');
  }
  // Copied but not removable yet writable over: counts as set aside.
  {
    const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-aside-copy-writable-'));
    await fs.writeFile(path.join(dataDir, 'save.json'), 'bad primary');
    await fs.writeFile(path.join(dataDir, 'save.bak.json'), JSON.stringify({
      version: 1, savedAt: Date.now() - 1000, emptySince: null,
      state: { wallet: 555, earned: 555, unlocked: {}, pads: {}, upgrades: {}, machines: {}, piles: {}, time: 3, done: false },
    }));
    const wrapped = { ...realFs };
    wrapped.rename = async (from, to) => {
      if (typeof to === 'string' && to.includes('save.corrupt-')) throw new Error('rename blocked');
      return realFs.rename(from, to);
    };
    wrapped.unlink = async (file) => {
      if (typeof file === 'string' && file.endsWith('save.json')) throw new Error('unlink blocked');
      return realFs.unlink(file);
    };
    const started = await startServer(t, { dataDir, fs: wrapped });
    const c = await joinClient(started.port, { id: 'player-one' });
    assert.equal(c.msg.S.wallet, 555, 'good backup used despite copy-only set-aside');
    const aside = (await fs.readdir(dataDir)).filter((f) => /^save\.corrupt-.*\.json$/.test(f));
    assert.equal(aside.length, 1);
    assert.equal(await fs.readFile(path.join(dataDir, aside[0]), 'utf8'), 'bad primary');
    await closeWs(c.ws);
    await withTimeout(started.srv.close(), 3000, 'server close');
    // Writing over the original is possible, so the next save replaces it
    // while the copy aside is preserved.
    assert.equal((await readSave(dataDir)).state.wallet, 555);
    assert.equal(await fs.readFile(path.join(dataDir, aside[0]), 'utf8'), 'bad primary');
  }
});

// ---------------------------------------------------------------------------
// Snapshots, steps, events
// ---------------------------------------------------------------------------

test('snapshot after every 2 steps, no event loss', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-snap2-'));
  let monoMs = 0;
  const sim = createFakeSim({ unlockAt: null, stepEvents: true, queueJoin: false });
  const { port } = await startServer(t, { dataDir, sim, mono: () => monoMs });
  const c = await joinClient(port, { id: 'player-one' });
  try {
    const seen = [];
    for (let cycle = 0; cycle < 3; cycle++) {
      monoMs += 2 * (1000 / 24);
      const snap = await c.coll.next((m) => m.t === 'snap', 3000, `snap ${cycle}`);
      assert.equal(snap.ev.length, 2, `snap ${cycle} has exactly 2 events`);
      for (const e of snap.ev) seen.push(e.n);
    }
    assert.deepEqual(seen, [1, 2, 3, 4, 5, 6], 'every step event delivered exactly once, in order');
  } finally {
    await closeWs(c.ws);
  }
});

test('catch-up limit: a huge mono jump runs at most 5 steps', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-catchup-'));
  let monoMs = 0;
  const sim = createFakeSim({ unlockAt: null });
  const { port } = await startServer(t, { dataDir, sim, mono: () => monoMs });
  const c = await joinClient(port, { id: 'player-one' });
  try {
    monoMs += 10_000; // 240 steps worth
    await sleep(80);
    assert.equal(sim.__state.steps, 5, `at most 5 catch-up steps, got ${sim.__state.steps}`);
  } finally {
    await closeWs(c.ws);
  }
});

test('view/step exceptions are logged, skip that snapshot, never send raw S', async (t) => {
  const { logs, logger } = makeLogger();
  const sim = createFakeSim();
  const { port } = await startServer(t, { sim, logger });
  const c = await joinClient(port, { id: 'player-one' });
  try {
    await c.coll.next((m) => m.t === 'snap', 3000, 'initial snap');
    c.coll.buffer.length = 0;
    sim.__control.throwView = true;
    await sleep(350);
    assert.equal(c.coll.buffer.filter((m) => m.t === 'snap').length, 0, 'no snapshot while view throws');
    assert.ok(logs.some((l) => l.includes('erro ao mostrar o jogo')), `view failure logged: ${logs.join(' | ')}`);
    sim.__control.throwView = false;
    const snap = await c.coll.next((m) => m.t === 'snap', 3000, 'snap after view recovers');
    assert.equal(snap.S._secret, undefined, 'never raw S');
    sim.__control.throwStep = true;
    await sleep(100);
    send(c.ws, { t: 'ping', n: 99 });
    assert.deepEqual(await c.coll.next((m) => m.t === 'pong', 2000, 'pong while step throws'), { t: 'pong', n: 99 });
    assert.ok(logs.some((l) => l.includes('erro no jogo')), `step failure logged: ${logs.join(' | ')}`);
    sim.__control.throwStep = false;
  } finally {
    await closeWs(c.ws);
  }
});

test('dead socket is terminated when it never answers ping', async (t) => {
  const { port } = await startServer(t);
  const socket = net.connect(port, '127.0.0.1');
  const key = Buffer.alloc(16).toString('base64');
  socket.write(
    `GET /ws HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n` +
    `Sec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\nOrigin: http://127.0.0.1:${port}\r\n\r\n`,
  );
  await withTimeout(new Promise((resolve) => socket.once('data', resolve)), 3000, 'raw upgrade response');
  // Never answer ping frames; the server must drop the socket (~10s).
  await Promise.race([
    new Promise((resolve) => socket.once('close', resolve)),
    sleep(15_000).then(() => { throw new Error('dead socket not terminated within 15s'); }),
  ]);
  const c = await joinClient(port, { id: 'player-one' });
  assert.equal(c.msg.t, 'welcome', 'server still alive after dropping dead socket');
  await closeWs(c.ws);
});

test('stalled HTTP request does not hang close()', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-stalled-'));
  const started = await startServer(t, { dataDir });
  const c = await joinClient(started.port, { id: 'player-one' });
  send(c.ws, { t: 'buy', id: 'shoes' });
  await c.coll.waitFor((m) => m.ev.some((e) => e.e === 'upgrade'), 3000, 'upgrade snap');
  // Partial request: headers never completed, connection held open.
  const stalled = net.connect(started.port, '127.0.0.1');
  stalled.write(`GET /app.js HTTP/1.1\r\nHost: 127.0.0.1:${started.port}\r\n`);
  await sleep(100);
  await Promise.race([
    started.srv.close(),
    sleep(1_000).then(() => { throw new Error('close() hung on a stalled HTTP request (closeAllConnections missing?)'); }),
  ]);
  assert.equal((await readSave(dataDir)).state.wallet, 50, 'save completed before shutdown finished');
  stalled.destroy();
});


test('file fsync: temp file and directory are fsynced on save', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-fsync-'));
  const counts = { tmp: 0, dir: 0 };
  const wrapped = { ...realFs };
  wrapped.open = async (...args) => {
    const h = await realFs.open(...args);
    const isTmp = typeof args[0] === 'string' && args[0].includes('save.json.tmp-');
    const isDir = typeof args[0] === 'string' && args[0] === dataDir;
    if (isTmp || isDir) {
      const orig = h.sync.bind(h);
      h.sync = async () => { if (isTmp) counts.tmp += 1; else counts.dir += 1; return orig(); };
    }
    return h;
  };
  const started = await startServer(t, { dataDir, fs: wrapped });
  const c = await joinClient(started.port, { id: 'player-one' });
  send(c.ws, { t: 'buy', id: 'shoes' });
  await waitForSave(dataDir, (p) => p.state.wallet === 50, 3000, 'save');
  assert.ok(counts.tmp >= 1, `temp file fsynced: ${JSON.stringify(counts)}`);
  // The save is visible as soon as it is renamed, a moment before the directory is synced.
  for (let i = 0; i < 100 && counts.dir === 0; i++) await sleep(20);
  assert.ok(counts.dir >= 1, `directory fsynced: ${JSON.stringify(counts)}`);
  await closeWs(c.ws);
});

test('load and shutdown messages are not throttled', async (t) => {
  // Frozen mono clock: throttled logs would fire only once per kind.
  const frozenMono = () => 0;
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-unthrottled-'));
  const { logs, logger } = makeLogger();
  await fs.writeFile(path.join(dataDir, 'save.json'), 'bad one');
  await fs.writeFile(path.join(dataDir, 'save.bak.json'), 'bad two');
  await startServer(t, { dataDir, mono: frozenMono, logger });
  assert.ok(logs.some((l) => l.includes('save.json está estragado')), `first unusable logged: ${logs.join(' | ')}`);
  assert.ok(logs.some((l) => l.includes('save.bak.json está estragado')), `second unusable logged despite frozen clock: ${logs.join(' | ')}`);
  assert.ok(logs.some((l) => l.includes('jogo novo')), `new game logged: ${logs.join(' | ')}`);
  // Backup-used message.
  const dataDir2 = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-unthrottled2-'));
  const cap2 = makeLogger();
  await fs.writeFile(path.join(dataDir2, 'save.json'), 'bad primary');
  await fs.writeFile(path.join(dataDir2, 'save.bak.json'), JSON.stringify({
    version: 1, savedAt: Date.now() - 1000, emptySince: null,
    state: { wallet: 42, earned: 42, unlocked: {}, pads: {}, upgrades: {}, machines: {}, piles: {}, time: 0, done: false },
  }));
  await startServer(t, { dataDir: dataDir2, mono: frozenMono, logger: cap2.logger });
  assert.ok(cap2.logs.some((l) => l.includes('cópia de segurança')), `backup use logged: ${cap2.logs.join(' | ')}`);
});

test('slow client: skipped snapshot events are queued for that socket', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-slow-'));
  let monoMs = 0;
  const sim = createFakeSim({ unlockAt: null, stepEvents: true, queueJoin: false, largeView: true });
  const { port } = await startServer(t, { dataDir, sim, mono: () => monoMs });
  const c = await joinClient(port, { id: 'slow-player' });
  try {
    monoMs += 1000; // mono-driven loop: advance before the first snapshot can appear
    await c.coll.next((m) => m.t === 'snap', 3000, 'initial snap');
    c.ws._socket.pause();
    for (let i = 0; i < 150; i++) { monoMs += 1000; await sleep(20); } // enough to fill also large socket buffers
    c.ws._socket.resume();
    let found = null;
    const drainDeadline = Date.now() + 10_000;
    for (let attempt = 0; attempt < 200 && !found && Date.now() < drainDeadline; attempt++) {
      monoMs += 2 * (1000 / 24);
      try {
        const snap = await c.coll.next((m) => m.t === 'snap', 300, `snap after resume ${attempt}`);
        if (snap.ev.length >= 20) found = snap;
      } catch { /* advance mono again to trigger another broadcast */ }
    }
    assert.ok(found, 'a snapshot carrying the queued events arrived');
    assert.ok(found.ev.length <= 202, `queue capped (200 + current): ${found.ev.length}`);
    assert.ok(found.ev.at(-1).n <= sim.__state.steps && found.ev.at(-1).n >= 100, 'queued events reach the paused period');
    for (let i = 1; i < found.ev.length; i++) {
      assert.equal(found.ev[i].n, found.ev[i - 1].n + 1, 'queued events consecutive, no gaps');
    }
  } finally {
    try { c.ws._socket.resume(); } catch {}
    await closeWs(c.ws);
  }
});

test('real shared/sim.js: pick, serve a guest, collect, restart keeps progress', async (t) => {
  const { default: realSim } = await import('../shared/sim.js').catch(() => ({ default: null }));
  const sim = realSim ?? (await import('../shared/sim.js'));
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-real-sim-'));
  const first = await startServer(t, { dataDir, sim });
  const id = 'real-player-1';
  const c = await joinClient(first.port, { id });
  assert.equal(c.msg.t, 'welcome');
  assert.equal(c.msg.S.wallet, 0);
  const me = (snap) => snap.S.players[id];
  let lastPos = { x: 0, z: -4 };
  const drive = async (target, shouldStop, timeout = 15000, label = 'drive') => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const dx = target.x - (lastPos?.x ?? 0), dz = target.z - (lastPos?.z ?? -4);
      send(c.ws, { t: 'move', x: target.x, z: target.z, ry: Math.atan2(dx, dz), moving: true });
      let snap;
      try { snap = await c.coll.next((m) => m.t === 'snap', 500, label); } catch { continue; }
      lastPos = me(snap) ? { x: me(snap).x, z: me(snap).z } : lastPos;
      if (shouldStop(snap)) return snap;
    }
    throw new Error(`timed out driving: ${label} (last pos ${JSON.stringify(lastPos)})`);
  };
  try {
    // Walk to the orange tree and pick an orange.
    await drive({ x: -5.5, z: -7.8 }, (snap) => (me(snap)?.carry || []).includes('orange'), 20000, 'tree');
    // Walk to poolA and serve the first guest (wants 1 orange).
    await drive({ x: -4.4, z: -4.3 }, (snap) => snap.ev.some((e) => e.e === 'serve' && e.pid === id), 20000, 'pool serve');
    // Wait for the coins to land in the poolA pile, then collect them via waypoints.
    await drive({ x: -4.4, z: -4.3 }, (snap) => (snap.S.piles.poolA || 0) > 0, 20000, 'pile pay');
    // Around the east side of the pool (a straight line south hits the solid).
    await drive({ x: -1.0, z: -4.3 }, (snap) => Math.hypot(me(snap).x + 1.0, me(snap).z + 4.3) < 0.6, 10000, 'waypoint east of pool');
    await drive({ x: -1.0, z: -0.2 }, (snap) => Math.hypot(me(snap).x + 1.0, me(snap).z + 0.2) < 0.6, 10000, 'waypoint by pile');
    await drive({ x: -1.3, z: -0.2 }, (snap) => snap.S.wallet > 0, 15000, 'collect');
  } finally {
    await closeWs(c.ws);
    await withTimeout(first.srv.close(), 3000, 'server close');
  }
  const saved = await readSave(dataDir);
  assert.ok(saved.state.wallet > 0, `collected coins saved: ${saved.state.wallet}`);
  assert.ok(saved.state.earned >= 3, 'earned kept');
  const second = await startServer(t, { dataDir, sim });
  const c2 = await joinClient(second.port, { id: 'real-player-2' });
  try {
    assert.equal(c2.msg.S.wallet, saved.state.wallet, 'progress kept after restart');
    assert.equal(c2.msg.S.earned, saved.state.earned);
    assert.ok(c2.msg.S.time > 0);
  } finally {
    await closeWs(c2.ws);
  }
});

// ---------------------------------------------------------------------------
// Real server/server.js as a child process
// ---------------------------------------------------------------------------

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function copyProject(t) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-proj-'));
  const root = path.join(base, 'proj');
  await fs.mkdir(root, { recursive: true });
  for (const dir of ['server', 'shared', 'vendor', 'client']) {
    await fs.cp(path.join(PROJECT_ROOT, dir), path.join(root, dir), { recursive: true });
  }
  await fs.writeFile(path.join(root, 'shared', 'sim.js'), `
export function createState(saved) {
  return { time: saved?.time ?? 0, wallet: saved?.wallet ?? 100, earned: saved?.earned ?? 100,
    unlocked: { ...(saved?.unlocked || {}) }, pads: {}, upgrades: { ...(saved?.upgrades || {}) },
    players: {}, helpers: [], guests: [], sources: {}, machines: {}, piles: {}, done: false };
}
export function addPlayer(S, p) { S.players[p.id] = { id: p.id, name: p.name, color: p.color, x: 0, z: -4, ry: 0, moving: false, carry: [], emote: null }; }
export function removePlayer(S, id) { delete S.players[id]; }
export function movePlayer(S, id, m) { Object.assign(S.players[id] || {}, m); }
export function buyUpgrade(S, id) { if (S.wallet < 50) return false; S.wallet -= 50; S.upgrades[id] = (S.upgrades[id] || 0) + 1; return true; }
export function dropCarry(S, id) { if (S.players[id]) S.players[id].carry = []; }
export function emote() {}
export function step(S, dt) { S.time += dt; return []; }
export function serialize(S) { return { wallet: S.wallet, earned: S.earned, unlocked: S.unlocked, pads: S.pads, upgrades: S.upgrades, machines: S.machines, piles: S.piles, time: S.time, done: S.done }; }
export function view(S) { return S; }
export function awayCoins() { return 0; }
`);
  t.after(async () => { try { await fs.rm(base, { recursive: true, force: true }); } catch {} });
  return root;
}

function spawnServer(root, env) {
  const child = spawn(process.execPath, [path.join(root, 'server', 'server.js')], {
    env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  return { child, output: () => out };
}

async function waitForPort(entry, timeout = 5000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const m = entry.output().match(/http:\/\/127\.0\.0\.1:(\d+)\//);
    if (m) return Number(m[1]);
    await sleep(30);
  }
  throw new Error(`child did not print a port: ${entry.output()}`);
}

function waitExit(child, timeout = 5000) {
  return Promise.race([
    new Promise((resolve) => child.once('exit', (code, signal) => resolve({ code, signal }))),
    sleep(timeout).then(() => { throw new Error('child did not exit in time'); }),
  ]);
}

test('real server/server.js child: SIGTERM (sent twice) actually saves', async (t) => {
  const root = await copyProject(t);
  const entry = spawnServer(root, { PORT: '0' });
  try {
    const port = await waitForPort(entry);
    const c = await joinClient(port, { id: 'player-one' });
    assert.equal(c.msg.t, 'welcome');
    send(c.ws, { t: 'buy', id: 'shoes' });
    await sleep(200);
    entry.child.kill('SIGTERM');
    entry.child.kill('SIGTERM'); // second signal during shutdown
    const exit = await waitExit(entry.child);
    assert.equal(exit.code, 0, `clean exit: ${exit}; output: ${entry.output()}`);
    const saved = JSON.parse(await fs.readFile(path.join(root, 'data', 'save.json'), 'utf8'));
    assert.equal(saved.version, 1);
    assert.equal(saved.state.wallet, 50, 'SIGTERM saved the purchase');
    assert.equal(saved.state.upgrades.shoes, 1);
    await closeWs(c.ws).catch(() => {});
  } finally {
    killChild(entry.child);
  }
});

test('real server/server.js child: SIGHUP saves and exits 0', async (t) => {
  const root = await copyProject(t);
  const entry = spawnServer(root, { PORT: '0' });
  try {
    const port = await waitForPort(entry);
    const c = await joinClient(port, { id: 'player-one' });
    send(c.ws, { t: 'buy', id: 'shoes' });
    await sleep(200);
    entry.child.kill('SIGHUP');
    const exit = await waitExit(entry.child);
    assert.equal(exit.code, 0, `SIGHUP exit: ${exit}; output: ${entry.output()}`);
    assert.equal(JSON.parse(await fs.readFile(path.join(root, 'data', 'save.json'), 'utf8')).state.wallet, 50);
    await closeWs(c.ws).catch(() => {});
  } finally {
    killChild(entry.child);
  }
});

test('real server/server.js child: the welcome names the first address printed for phones', async (t) => {
  const root = await copyProject(t);
  const entry = spawnServer(root, { PORT: '0' });
  try {
    const port = await waitForPort(entry);
    await sleep(100); // the addresses are printed right after the port
    const printed = entry.output().match(/celular \(mesmo Wi-Fi\): (http:\/\/[\d.]+:\d+)\//);
    const c = await joinClient(port, { id: 'player-one' });
    assert.equal(c.msg.lan, printed ? printed[1] : null);
    if (printed) assert.ok(printed[1].endsWith(`:${port}`));
    await closeWs(c.ws);
  } finally {
    killChild(entry.child);
  }
});

test('real server/server.js child: port already in use prints one friendly line, exits 1', async (t) => {
  const root = await copyProject(t);
  const first = spawnServer(root, { PORT: '0' });
  let second = null;
  try {
    const port = await waitForPort(first);
    second = spawnServer(root, { PORT: String(port) });
    const exit = await waitExit(second.child);
    assert.equal(exit.code, 1, `exit 1 on EADDRINUSE: ${exit}`);
    assert.match(second.output(), /já está em uso/);
    assert.doesNotMatch(second.output(), /at\s+\S+\s+\(/, 'no stack trace');
    first.child.kill('SIGTERM');
    assert.equal((await waitExit(first.child)).code, 0);
  } finally {
    killChild(first.child);
    if (second) killChild(second.child);
  }
});

test('real server/server.js child: a save that cannot be read stops the start with one clear line', async (t) => {
  const root = await copyProject(t);
  await fs.mkdir(path.join(root, 'data', 'save.json'), { recursive: true }); // reading a folder fails every time
  const entry = spawnServer(root, { PORT: '0' });
  try {
    assert.equal((await waitExit(entry.child)).code, 1);
    assert.match(entry.output(), /^O Capybara Springs não abriu: .*save\.json existe, mas não consegui ler.*\n$/);
    assert.deepEqual(await fs.readdir(path.join(root, 'data')), ['save.json']);
  } finally {
    killChild(entry.child);
  }
});

test('server.js entry wires sim, signals, default port and host', async () => {
  const src = await fs.readFile(new URL('../server/server.js', import.meta.url), 'utf8');
  assert.match(src, /from '\.\.\/shared\/sim\.js'/);
  assert.match(src, /SIGINT/);
  assert.match(src, /SIGTERM/);
  assert.match(src, /SIGHUP/);
  assert.match(src, /8377/);
  assert.match(src, /0\.0\.0\.0/);
});
