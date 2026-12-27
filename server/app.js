import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from '../vendor/ws/wrapper.mjs';
import { PROTOCOL, COLORS, MAX_PLAYERS, UPGRADES, EMOTES } from '../shared/config.js';

const STEP_DT = 1 / 24;
const SNAP_DT = 1 / 12;
const MAX_CATCHUP = 5;
const MAX_BUFFERED_AMOUNT = 64 * 1024;
const SAVE_INTERVAL_MS = 10_000;
const PING_INTERVAL_MS = 5_000;
const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const CONTROL_RE = /[\u0000-\u001F\u007F-\u009F]/;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.xml': 'application/xml; charset=utf-8',
};
const GZIP_EXTS = new Set(['.js', '.mjs', '.css', '.html', '.htm', '.json', '.svg', '.xml', '.txt']);

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

async function uniqueCorruptPath(dataDir) {
  const stamp = Date.now();
  let candidate = path.join(dataDir, `save.corrupt-${stamp}.json`);
  let n = 1;
  while (true) {
    try {
      await fs.access(candidate);
      n += 1;
      candidate = path.join(dataDir, `save.corrupt-${stamp}-${n}.json`);
    } catch {
      return candidate;
    }
  }
}

async function readSaveFile(file) {
  let text;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') return { status: 'missing' };
    return { status: 'corrupt' };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { status: 'corrupt' };
  }
  if (
    !isPlainObject(parsed) ||
    parsed.version !== 1 ||
    !isFiniteNumber(parsed.savedAt) ||
    !isPlainObject(parsed.state)
  ) {
    return { status: 'corrupt' };
  }
  return { status: 'ok', envelope: parsed };
}

async function moveAside(file, dataDir) {
  try {
    const dest = await uniqueCorruptPath(dataDir);
    await fs.rename(file, dest);
  } catch {
    // Never let a bad backup move break startup; the next valid save
    // will not touch this file until it is the current save.
  }
}

export async function createGameServer(options = {}) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const port = options.port ?? 8377;
  const host = options.host ?? '0.0.0.0';
  const dataDir = options.dataDir ?? path.resolve(here, '..', 'data');
  const clientDir = options.clientDir ?? path.resolve(here, '..', 'client');
  const sharedDir = options.sharedDir ?? path.resolve(here, '..', 'shared');
  const sim = options.sim;

  if (!sim || typeof sim.createState !== 'function') {
    throw new Error('createGameServer requires a sim with createState()');
  }

  const savePath = path.join(dataDir, 'save.json');
  const bakPath = path.join(dataDir, 'save.bak.json');

  // ---- Load initial state -------------------------------------------------
  let S;
  let emptySince = null; // ms epoch when nobody was connected, if known

  try {
    await fs.mkdir(dataDir, { recursive: true });
  } catch {
    // writeSaveOnce will retry; a missing dataDir is not fatal at load.
  }

  let envelope = null;
  const primary = await readSaveFile(savePath);
  if (primary.status === 'ok') {
    envelope = primary.envelope;
  } else if (primary.status === 'corrupt') {
    await moveAside(savePath, dataDir);
    const backup = await readSaveFile(bakPath);
    if (backup.status === 'ok') {
      envelope = backup.envelope;
    } else if (backup.status === 'corrupt') {
      await moveAside(bakPath, dataDir);
    }
  } else {
    // missing: fall back to the backup
    const backup = await readSaveFile(bakPath);
    if (backup.status === 'ok') {
      envelope = backup.envelope;
    } else if (backup.status === 'corrupt') {
      await moveAside(bakPath, dataDir);
    }
  }

  if (envelope) {
    try {
      S = sim.createState(envelope.state);
    } catch {
      try { S = sim.createState(); } catch { throw new Error('sim.createState failed'); }
    }
    if (isFiniteNumber(envelope.savedAt)) emptySince = envelope.savedAt;
  } else {
    S = sim.createState();
  }

  // ---- Save queue (writes never overlap) ----------------------------------
  let dirty = false;
  let stateVersion = 0;
  let saveCounter = 0;
  let saveInFlight = null;
  let saveRequestedAgain = false;
  let shuttingDown = false;

  function markDirty() {
    dirty = true;
    stateVersion += 1;
  }

  async function writeSaveOnce() {
    if (typeof sim.serialize !== 'function') {
      throw new Error('sim.serialize is required to save');
    }
    const versionAtStart = stateVersion;
    const state = sim.serialize(S);
    const envelopeOut = { version: 1, savedAt: Date.now(), state };
    const data = JSON.stringify(envelopeOut);
    await fs.mkdir(dataDir, { recursive: true });
    const tmpPath = path.join(dataDir, `save.json.tmp-${process.pid}-${++saveCounter}`);
    const handle = await fs.open(tmpPath, 'w');
    try {
      await handle.writeFile(data);
      await handle.sync();
    } finally {
      await handle.close();
    }
    try {
      await fs.rename(savePath, bakPath);
    } catch (err) {
      if (err && err.code !== 'ENOENT') {
        try { await fs.unlink(tmpPath); } catch {}
        throw err;
      }
    }
    await fs.rename(tmpPath, savePath);
    if (stateVersion === versionAtStart) dirty = false;
    else dirty = true;
  }

  function requestSave() {
    if (saveInFlight) {
      saveRequestedAgain = true;
      return saveInFlight;
    }
    saveInFlight = (async () => {
      try {
        while (true) {
          saveRequestedAgain = false;
          try {
            await writeSaveOnce();
          } catch {
            dirty = true;
            break;
          }
          if (!saveRequestedAgain) break;
        }
      } finally {
        saveInFlight = null;
      }
    })();
    return saveInFlight;
  }

  // ---- Pending events / helpers -------------------------------------------
  const pendingEvents = [];
  function collectEvents(ret) {
    if (Array.isArray(ret)) {
      for (const ev of ret) if (isPlainObject(ev)) pendingEvents.push(ev);
    }
  }
  function eventsIncludeSaveTrigger(events) {
    return events.some((ev) => ev && (ev.e === 'unlock' || ev.e === 'upgrade'));
  }
  function viewOf() {
    try {
      return typeof sim.view === 'function' ? sim.view(S) : S;
    } catch {
      return S;
    }
  }

  // ---- Static files --------------------------------------------------------
  const fileCache = new Map(); // abs path -> { mtimeMs, size, etag, raw, gz }

  async function handleStatic(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }
    // Use the raw request target: new URL() would normalise away
    // /../ segments before the traversal check below could see them.
    const rawPath = String(req.url || '').split('?')[0].split('#')[0] || '/';
    // Decode repeatedly so %252e%252e%252f is caught as well as %2e%2e%2f.
    let decoded;
    try {
      decoded = rawPath;
      for (let i = 0; i < 3; i++) {
        const next = decodeURIComponent(decoded);
        if (next === decoded) break;
        decoded = next;
      }
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }
    if (decoded.includes('\0') || decoded.includes('\\')) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const segments = decoded.split('/');
    if (segments.some((seg) => seg === '..' || seg === '.' || (seg.length > 0 && seg.startsWith('.')))) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    let root;
    let rel;
    if (decoded === '/') {
      root = clientDir;
      rel = '/index.html';
    } else if (decoded === '/shared' || decoded.startsWith('/shared/')) {
      root = sharedDir;
      rel = decoded.slice('/shared'.length);
      if (!rel || rel.endsWith('/')) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
    } else {
      root = clientDir;
      rel = decoded;
      if (rel.endsWith('/')) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
    }

    const abs = path.resolve(root, '.' + rel);
    if (abs !== root && !abs.startsWith(root + path.sep)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    let stat;
    try {
      stat = await fs.stat(abs);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    if (!stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(abs).toLowerCase();
    const etag = `"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache' });
      res.end();
      return;
    }

    let entry = fileCache.get(abs);
    if (!entry || entry.mtimeMs !== stat.mtimeMs || entry.size !== stat.size || entry.etag !== etag) {
      const raw = await fs.readFile(abs);
      entry = {
        mtimeMs: stat.mtimeMs,
        size: stat.size,
        etag,
        raw,
        gz: GZIP_EXTS.has(ext) ? zlib.gzipSync(raw) : null,
      };
      fileCache.set(abs, entry);
    }

    const acceptGzip = String(req.headers['accept-encoding'] || '')
      .split(',')
      .some((part) => part.trim().toLowerCase().startsWith('gzip'));
    const useGzip = Boolean(entry.gz && acceptGzip);
    const body = useGzip ? entry.gz : entry.raw;

    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      ETag: entry.etag,
      'Content-Length': body.length,
    };
    if (useGzip) {
      headers['Content-Encoding'] = 'gzip';
      headers.Vary = 'Accept-Encoding';
    }
    res.writeHead(200, headers);
    if (req.method === 'HEAD') res.end();
    else res.end(body);
  }

  const httpServer = http.createServer((req, res) => {
    handleStatic(req, res).catch(() => {
      try {
        if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Internal Server Error');
      } catch {}
    });
  });

  // ---- WebSocket ------------------------------------------------------------
  const players = new Map(); // pid -> { socket }
  const allSockets = new Set();

  function sendJson(socket, obj) {
    try {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(obj));
    } catch {}
  }
  function sendErr(socket, code) {
    sendJson(socket, { t: 'err', code });
  }

  function broadcastSnap() {
    if (players.size === 0) return;
    const ev = pendingEvents.splice(0, pendingEvents.length);
    const payload = JSON.stringify({ t: 'snap', S: viewOf(), ev });
    for (const { socket } of players.values()) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      if (socket.bufferedAmount > MAX_BUFFERED_AMOUNT) continue;
      try { socket.send(payload); } catch {}
    }
  }

  // ---- Simulation loop ------------------------------------------------------
  let loopTimer = null;
  let lastTick = 0;
  let accumulator = 0;
  let lastSnapAt = 0;
  let lastPeriodicSaveAt = Date.now();

  function tick() {
    if (shuttingDown) return;
    const now = Date.now();
    if (!lastTick) lastTick = now;
    let elapsed = (now - lastTick) / 1000;
    lastTick = now;
    if (!Number.isFinite(elapsed) || elapsed < 0) elapsed = 0;
    if (elapsed > 1) elapsed = 1; // avoid a huge catch-up burst after a stall
    accumulator += elapsed;

    let steps = 0;
    let needSave = false;
    while (accumulator >= STEP_DT && steps < MAX_CATCHUP) {
      let evs = [];
      try {
        const ret = typeof sim.step === 'function' ? sim.step(S, STEP_DT) : [];
        if (Array.isArray(ret)) evs = ret;
      } catch {
        evs = [];
      }
      for (const ev of evs) if (isPlainObject(ev)) pendingEvents.push(ev);
      if (evs.length && eventsIncludeSaveTrigger(evs)) needSave = true;
      markDirty();
      accumulator -= STEP_DT;
      steps += 1;
    }
    if (steps >= MAX_CATCHUP && accumulator >= STEP_DT) accumulator = 0;
    if (needSave) requestSave();

    if (players.size > 0 && dirty && now - lastPeriodicSaveAt >= SAVE_INTERVAL_MS) {
      lastPeriodicSaveAt = now;
      requestSave();
    }

    if (players.size > 0 && (lastSnapAt === 0 || now - lastSnapAt >= SNAP_DT * 1000)) {
      lastSnapAt = now;
      broadcastSnap();
    }
  }

  function startLoop() {
    if (loopTimer || shuttingDown || players.size === 0) return;
    lastTick = Date.now();
    accumulator = 0;
    lastSnapAt = 0;
    lastPeriodicSaveAt = Date.now();
    loopTimer = setInterval(tick, 20);
  }
  function stopLoop() {
    if (loopTimer) {
      clearInterval(loopTimer);
      loopTimer = null;
    }
  }

  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });

  wss.on('connection', (socket) => {
    socket._isAlive = true;
    socket._playerId = null;
    allSockets.add(socket);
    socket.on('pong', () => { socket._isAlive = true; });
    socket.on('error', () => {});
    socket.on('close', () => {
      allSockets.delete(socket);
      const pid = socket._playerId;
      socket._playerId = null;
      if (!pid) return;
      if (players.get(pid)?.socket !== socket) return; // replaced socket
      players.delete(pid);
      try {
        const ret = typeof sim.removePlayer === 'function' ? sim.removePlayer(S, pid) : undefined;
        collectEvents(ret);
      } catch {}
      markDirty();
      if (players.size === 0) {
        stopLoop();
        emptySince = Date.now();
        requestSave();
      }
    });

    socket.on('message', (data) => {
      try {
        // ws delivers text frames as Buffers; binary garbage will fail JSON parsing.
        let text;
        if (typeof data === 'string') text = data;
        else if (Buffer.isBuffer(data)) text = data.toString('utf8');
        else if (data instanceof ArrayBuffer) text = Buffer.from(data).toString('utf8');
        else if (Array.isArray(data)) text = Buffer.concat(data).toString('utf8');
        else return;
        let msg;
        try {
          msg = JSON.parse(text);
        } catch {
          sendErr(socket, 'bad');
          return;
        }
        if (!isPlainObject(msg) || typeof msg.t !== 'string') {
          sendErr(socket, 'bad');
          return;
        }

        if (msg.t === 'join') {
          handleJoin(socket, msg);
          return;
        }

        const pid = socket._playerId;
        if (!pid) {
          sendErr(socket, 'bad');
          return;
        }

        switch (msg.t) {
          case 'move': {
            if (!isFiniteNumber(msg.x) || !isFiniteNumber(msg.z) || !isFiniteNumber(msg.ry) || typeof msg.moving !== 'boolean') {
              sendErr(socket, 'bad');
              return;
            }
            try {
              const ret = sim.movePlayer(S, pid, { x: msg.x, z: msg.z, ry: msg.ry, moving: msg.moving });
              collectEvents(ret);
            } catch {
              sendErr(socket, 'bad');
            }
            return;
          }
          case 'buy': {
            if (typeof msg.id !== 'string' || !(msg.id in UPGRADES)) {
              sendErr(socket, 'bad');
              return;
            }
            try {
              const ret = sim.buyUpgrade(S, msg.id);
              collectEvents(ret);
            } catch {
              sendErr(socket, 'bad');
            }
            return;
          }
          case 'drop': {
            try {
              const ret = sim.dropCarry(S, pid);
              collectEvents(ret);
            } catch {
              sendErr(socket, 'bad');
            }
            return;
          }
          case 'emote': {
            if (typeof msg.k !== 'string' || !EMOTES.includes(msg.k)) {
              sendErr(socket, 'bad');
              return;
            }
            try {
              const ret = sim.emote(S, pid, msg.k);
              collectEvents(ret);
            } catch {
              sendErr(socket, 'bad');
            }
            return;
          }
          case 'ping': {
            if (!isFiniteNumber(msg.n)) {
              sendErr(socket, 'bad');
              return;
            }
            sendJson(socket, { t: 'pong', n: msg.n });
            return;
          }
          default: {
            sendErr(socket, 'bad');
            return;
          }
        }
      } catch {
        // Never crash on a bad message.
      }
    });
  });

  function handleJoin(socket, msg) {
    if (socket._playerId) {
      sendErr(socket, 'bad');
      return;
    }
    if (msg.v !== PROTOCOL) {
      sendErr(socket, 'version');
      try { socket.close(1008, 'version'); } catch {}
      return;
    }
    if (typeof msg.id !== 'string' || !ID_RE.test(msg.id)) {
      sendErr(socket, 'bad');
      return;
    }
    if (typeof msg.name !== 'string') {
      sendErr(socket, 'bad');
      return;
    }
    const trimmed = msg.name.trim();
    if (!trimmed || trimmed.length > 12 || CONTROL_RE.test(trimmed)) {
      sendErr(socket, 'bad');
      return;
    }
    if (typeof msg.color !== 'string' || !COLORS.includes(msg.color)) {
      sendErr(socket, 'bad');
      return;
    }

    const pid = msg.id;
    const existing = players.get(pid);
    const isReconnect = Boolean(existing);

    if (!isReconnect && players.size >= MAX_PLAYERS) {
      sendErr(socket, 'full');
      try { socket.close(1008, 'full'); } catch {}
      return;
    }

    // Away coins: only for the first player after an empty period.
    let away = 0;
    if (players.size === 0 && emptySince != null) {
      const seconds = (Date.now() - emptySince) / 1000;
      if (seconds >= 60) {
        try {
          const calc = typeof sim.awayCoins === 'function' ? sim.awayCoins(S, seconds) : 0;
          if (isFiniteNumber(calc) && calc > 0) {
            away = Math.floor(calc);
            if (away > 0) {
              S.wallet = (isFiniteNumber(S.wallet) ? S.wallet : 0) + away;
              S.earned = (isFiniteNumber(S.earned) ? S.earned : 0) + away;
              markDirty();
            }
          }
        } catch {}
      }
      emptySince = null;
    }

    if (isReconnect && existing.socket !== socket) {
      const old = existing.socket;
      old._playerId = null;
      try { old.close(1000, 'replaced'); } catch {}
    }

    if (!isReconnect) {
      try {
        const ret = sim.addPlayer(S, { id: pid, name: trimmed, color: msg.color });
        collectEvents(ret);
      } catch {
        sendErr(socket, 'bad');
        return;
      }
      markDirty();
    } else {
      try {
        const p = S && S.players && typeof S.players === 'object' ? S.players[pid] : null;
        if (p && typeof p === 'object') {
          p.name = trimmed;
          p.color = msg.color;
        }
      } catch {}
    }

    players.set(pid, { socket });
    socket._playerId = pid;
    startLoop();
    sendJson(socket, { t: 'welcome', v: PROTOCOL, you: pid, S: viewOf(), away });
  }

  const pingTimer = setInterval(() => {
    for (const socket of [...allSockets]) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      if (!socket._isAlive) {
        try { socket.terminate(); } catch {}
        continue;
      }
      socket._isAlive = false;
      try { socket.ping(); } catch {}
    }
  }, PING_INTERVAL_MS);

  httpServer.on('upgrade', (req, socket, head) => {
    const pathname = String(req.url || '').split('?')[0].split('#')[0];
    if (pathname !== '/ws') {
      try { socket.write('HTTP/1.1 404 Not Found\r\n\r\n'); } catch {}
      socket.destroy();
      return;
    }
    const origin = req.headers.origin;
    if (origin) {
      let originHost;
      try {
        originHost = new URL(origin).host;
      } catch {
        try { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); } catch {}
        socket.destroy();
        return;
      }
      if (!req.headers.host || originHost !== req.headers.host) {
        try { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); } catch {}
        socket.destroy();
        return;
      }
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  await new Promise((resolve, reject) => {
    const onError = (err) => reject(err);
    httpServer.once('error', onError);
    httpServer.listen(port, host, () => {
      httpServer.removeListener('error', onError);
      httpServer.on('error', () => {});
      resolve();
    });
  });

  const actualPort = httpServer.address().port;

  let closePromise = null;
  async function close() {
    if (closePromise) return closePromise;
    shuttingDown = true;
    closePromise = (async () => {
      stopLoop();
      clearInterval(pingTimer);
      for (const socket of [...allSockets]) {
        try { socket.terminate(); } catch {}
      }
      allSockets.clear();
      players.clear();
      await new Promise((resolve) => {
        try { wss.close(() => resolve()); } catch { resolve(); }
      });
      await new Promise((resolve) => {
        if (!httpServer.listening) return resolve();
        try { httpServer.close(() => resolve()); } catch { resolve(); }
      });
      try { await requestSave(); } catch {}
    })();
    return closePromise;
  }

  return { port: actualPort, close };
}

export default createGameServer;
