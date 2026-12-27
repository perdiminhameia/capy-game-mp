import http from 'node:http';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { WebSocketServer, WebSocket } from '../vendor/ws/wrapper.mjs';
import { PROTOCOL, COLORS, MAX_PLAYERS, UPGRADES, EMOTES } from '../shared/config.js';

const STEP_DT = 1 / 24;
const MAX_CATCHUP = 5;
const MAX_BUFFERED_AMOUNT = 64 * 1024;
const SAVE_INTERVAL_MS = 10_000;
const PING_INTERVAL_MS = 5_000;
const LOG_THROTTLE_MS = 10_000;
const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const CONTROL_RE = /[\u0000-\u001F\u007F-\u009F]/;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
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
const GZIP_EXTS = new Set(['.js', '.mjs', '.css', '.html', '.htm', '.json', '.webmanifest', '.svg', '.xml', '.txt']);

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}
const sleepReal = (ms) => new Promise((r) => setTimeout(r, ms));

export async function createGameServer(options = {}) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const port = options.port ?? 8377;
  const host = options.host ?? '0.0.0.0';
  const dataDir = options.dataDir ?? path.resolve(here, '..', 'data');
  const clientDir = options.clientDir ?? path.resolve(here, '..', 'client');
  const sharedDir = options.sharedDir ?? path.resolve(here, '..', 'shared');
  const sim = options.sim;

  // Test-only injections; defaults are the real clock / fs / console.
  const now = typeof options.now === 'function' ? options.now : () => Date.now();
  const mono = typeof options.mono === 'function' ? options.mono : () => performance.now();
  const fsp = options.fs ?? fsPromises;
  const injectedLogger = options.logger ?? console;

  // Throttled logging: at most one line per kind per 10 s (mono clock).
  const lastLogAt = new Map();
  function log(kind, message, opts = {}) {
    try {
      const t = mono();
      const last = lastLogAt.get(kind);
      if (!opts.force && last !== undefined && t - last < LOG_THROTTLE_MS) return;
      lastLogAt.set(kind, t);
      const text = `${kind}: ${message}`;
      if (typeof injectedLogger === 'function') injectedLogger(text);
      else if (injectedLogger && typeof injectedLogger.error === 'function') injectedLogger.error(text);
      else console.error(text);
    } catch {}
  }

  if (!sim || typeof sim.createState !== 'function') {
    throw new Error('createGameServer requires a sim with createState()');
  }

  const savePath = path.join(dataDir, 'save.json');
  const bakPath = path.join(dataDir, 'save.bak.json');

  async function uniqueCorruptPath() {
    const stamp = now();
    let candidate = path.join(dataDir, `save.corrupt-${stamp}.json`);
    let n = 1;
    while (true) {
      try {
        await fsp.access(candidate);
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
      text = await fsp.readFile(file, 'utf8');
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

  function saveUnusableError(file) {
    const err = new Error(
      `Capybara Springs cannot start: ${path.basename(file)} is unusable and could not be set aside; ` +
      'leaving all save files untouched',
    );
    err.code = 'SAVE_UNUSABLE';
    return err;
  }

  // Set an unusable file aside. Returns true only if it is safely set aside:
  // renamed away, or copied away and the original removed, or copied away
  // and writing over the original is still possible. Returns false when
  // neither move nor copy (with a writable original) is possible.
  async function moveAside(file) {
    const dest = await uniqueCorruptPath();
    try {
      await fsp.rename(file, dest);
      log('load', `moved unusable ${path.basename(file)} aside as ${path.basename(dest)}`, { force: true });
      return true;
    } catch {}
    try {
      await fsp.copyFile(file, dest);
    } catch (err) {
      log('load', `could not move unusable ${path.basename(file)} aside: ${err?.message || err}`, { force: true });
      return false;
    }
    log('load', `copied unusable ${path.basename(file)} aside as ${path.basename(dest)}`, { force: true });
    try {
      await fsp.unlink(file);
      return true;
    } catch {}
    // Copied but not removable: only counts as set aside if writing over
    // the original is still possible (probe with 'r+', no truncation).
    try {
      const handle = await fsp.open(file, 'r+');
      try { await handle.close(); } catch {}
      log('load', `copied aside but could not remove ${path.basename(file)}; writing over it is possible`, { force: true });
      return true;
    } catch {
      try { await fsp.unlink(dest); } catch {} // leave all files untouched
      log('load', `copied aside but could not remove ${path.basename(file)} and writing over it is not possible`, { force: true });
      return false;
    }
  }

  async function fsyncDir() {
    try {
      const handle = await fsp.open(dataDir, 'r');
      try { await handle.sync(); } finally { await handle.close(); }
    } catch {}
  }

  // ---- Load initial state -------------------------------------------------
  let S = null;
  let envelope = null;
  let emptySince = null; // ms epoch when nobody was connected, if known

  try {
    await fsp.mkdir(dataDir, { recursive: true });
  } catch (err) {
    log('save', `could not create data dir: ${err?.message || err}`);
  }

  // Remove stale temp files left by an interrupted write.
  try {
    const entries = await fsp.readdir(dataDir);
    for (const entry of entries) {
      if (typeof entry === 'string' && entry.startsWith('save.json.tmp-')) {
        try { await fsp.unlink(path.join(dataDir, entry)); } catch {}
      }
    }
  } catch {}

  for (const file of [savePath, bakPath]) {
    const res = await readSaveFile(file);
    if (res.status === 'missing') continue;
    if (res.status === 'corrupt') {
      log('load', `${path.basename(file)} is unusable`, { force: true });
      if (!(await moveAside(file))) throw saveUnusableError(file);
      continue;
    }
    try {
      S = sim.createState(res.envelope.state);
      envelope = res.envelope;
      if (file === bakPath) log('load', 'using backup save (save.bak.json)', { force: true });
      break;
    } catch (err) {
      log('load', `createState threw for ${path.basename(file)}: ${err?.message || err}`, { force: true });
      log('load', `${path.basename(file)} is unusable`, { force: true });
      if (!(await moveAside(file))) throw saveUnusableError(file);
      S = null;
      envelope = null;
    }
  }
  if (!S) {
    log('load', 'no usable save found; starting a new game', { force: true });
    S = sim.createState();
  }
  if (envelope) {
    // A null/invalid/missing emptySince means "unknown": fall back to
    // savedAt, so a crash or shutdown while someone was playing does
    // not erase the absence that follows it.
    emptySince = isFiniteNumber(envelope.emptySince)
      ? envelope.emptySince
      : (isFiniteNumber(envelope.savedAt) ? envelope.savedAt : null);
  }

  // ---- Save queue (writes never overlap) ----------------------------------
  let dirty = false;
  let stateVersion = 0;
  let saveCounter = 0;
  let saveInFlight = null;
  let savePending = false;
  let saveRetry = false;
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
    const envelopeOut = {
      version: 1,
      savedAt: now(),
      emptySince: players.size > 0 ? null : (isFiniteNumber(emptySince) ? emptySince : null),
      state,
    };
    const data = JSON.stringify(envelopeOut);
    await fsp.mkdir(dataDir, { recursive: true });
    const tmpPath = path.join(dataDir, `save.json.tmp-${process.pid}-${++saveCounter}`);
    let handle = null;
    try {
      handle = await fsp.open(tmpPath, 'w');
      await handle.writeFile(data);
      await handle.sync();
      await handle.close();
      handle = null;
      // Make the backup first (hard link, falling back to copy) so the
      // last good save.json stays in place until the rename below.
      try {
        await fsp.stat(savePath);
        try { await fsp.unlink(bakPath); } catch (e) { if (e?.code !== 'ENOENT') throw e; }
        try { await fsp.link(savePath, bakPath); }
        catch { await fsp.copyFile(savePath, bakPath); }
      } catch (err) {
        if (err?.code !== 'ENOENT') log('save-backup', `backup failed: ${err?.message || err}`);
      }
      await fsp.rename(tmpPath, savePath);
      await fsyncDir();
      if (stateVersion === versionAtStart) dirty = false;
      else dirty = true;
      return true;
    } catch (err) {
      if (handle) { try { await handle.close(); } catch {} }
      try { await fsp.unlink(tmpPath); } catch {}
      throw err;
    }
  }

  async function runSaveChain() {
    let lastOk = true;
    try {
      while (true) {
        savePending = false;
        const retry = saveRetry;
        let ok = false;
        if (retry) {
          for (let attempt = 1; attempt <= 3; attempt++) {
            try {
              await writeSaveOnce();
              ok = true;
              break;
            } catch (err) {
              log('save', `save failed (attempt ${attempt}/3): ${err?.message || err}`);
              dirty = true;
              if (attempt < 3) await sleepReal(50);
            }
          }
        } else {
          try {
            await writeSaveOnce();
            ok = true;
          } catch (err) {
            log('save', `save failed: ${err?.message || err}`);
            dirty = true;
          }
        }
        lastOk = ok;
        if (!savePending) break;
        // A save was requested while this one ran: do another round
        // instead of dropping it.
      }
    } catch (err) {
      log('save', `save failed: ${err?.message || err}`);
      dirty = true;
      lastOk = false;
    } finally {
      saveInFlight = null;
    }
    return lastOk;
  }

  function requestSave(opts = {}) {
    if (opts.shutdown) saveRetry = true;
    if (!saveInFlight && !dirty) return Promise.resolve(true);
    if (saveInFlight) {
      savePending = true;
      return saveInFlight;
    }
    saveInFlight = runSaveChain();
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
  function tryView() {
    try {
      if (typeof sim.view !== 'function') throw new Error('sim.view is not a function');
      return { ok: true, view: sim.view(S) };
    } catch (err) {
      log('sim-view', `view threw: ${err?.message || err}`);
      return { ok: false };
    }
  }

  // ---- Static files --------------------------------------------------------
  const fileCache = new Map();

  async function handleStatic(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }
    const rawPath = String(req.url || '').split('?')[0].split('#')[0] || '/';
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
      stat = await fsp.stat(abs);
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
      const raw = await fsp.readFile(abs);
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
  const players = new Map();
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
    const viewed = tryView();
    if (!viewed.ok) return; // skip this snapshot; keep pendingEvents for the next one
    const ev = pendingEvents.splice(0, pendingEvents.length);
    for (const entry of players.values()) {
      if (entry.socket.readyState !== WebSocket.OPEN) continue;
      const eventsForSocket = [...(entry.pending || []), ...ev];
      if (entry.socket.bufferedAmount > MAX_BUFFERED_AMOUNT) {
        // Slow client: keep its events (newest win, at most 200) for its next snapshot.
        entry.pending = eventsForSocket.slice(-200);
        continue;
      }
      entry.pending = [];
      try {
        entry.socket.send(JSON.stringify({ t: 'snap', S: viewed.view, ev: eventsForSocket }));
      } catch {}
    }
  }

  // ---- Simulation loop (monotonic clock; one snapshot per 2 steps) ---------
  let loopTimer = null;
  let lastTickMono = null;
  let accumulator = 0;
  let stepsSinceSnap = 0;
  let lastPeriodicSaveMono = 0;

  function tick() {
    try {
      if (shuttingDown) return;
      const monoNow = mono();
      if (lastTickMono === null) lastTickMono = monoNow;
      let elapsed = (monoNow - lastTickMono) / 1000;
      lastTickMono = monoNow;
      if (!Number.isFinite(elapsed) || elapsed < 0) elapsed = 0;
      if (elapsed > 1) elapsed = 1;
      accumulator += elapsed;

      let steps = 0;
      let needSave = false;
      while (accumulator >= STEP_DT && steps < MAX_CATCHUP) {
        let evs = [];
        try {
          const ret = typeof sim.step === 'function' ? sim.step(S, STEP_DT) : [];
          if (Array.isArray(ret)) evs = ret;
        } catch (err) {
          log('sim-step', `step threw: ${err?.message || err}`);
          evs = [];
        }
        for (const ev of evs) if (isPlainObject(ev)) pendingEvents.push(ev);
        if (evs.length && eventsIncludeSaveTrigger(evs)) needSave = true;
        markDirty();
        accumulator -= STEP_DT;
        steps += 1;
        stepsSinceSnap += 1;
        if (stepsSinceSnap >= 2) {
          stepsSinceSnap = 0;
          broadcastSnap();
        }
      }
      if (steps >= MAX_CATCHUP && accumulator >= STEP_DT) accumulator = 0;
      if (needSave) void requestSave();
      if (players.size > 0 && dirty && monoNow - lastPeriodicSaveMono >= SAVE_INTERVAL_MS) {
        lastPeriodicSaveMono = monoNow;
        void requestSave();
      }
    } catch (err) {
      log('sim-step', `tick failed: ${err?.message || err}`);
    }
  }

  function startLoop() {
    if (loopTimer || shuttingDown || players.size === 0) return;
    lastTickMono = mono();
    accumulator = 0;
    stepsSinceSnap = 0;
    lastPeriodicSaveMono = mono();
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
      try {
        allSockets.delete(socket);
        const pid = socket._playerId;
        socket._playerId = null;
        if (!pid) return;
        if (players.get(pid)?.socket !== socket) return;
        players.delete(pid);
        try {
          const ret = typeof sim.removePlayer === 'function' ? sim.removePlayer(S, pid) : undefined;
          collectEvents(ret);
        } catch {}
        markDirty();
        if (players.size === 0) {
          stopLoop();
          emptySince = now();
          void requestSave();
        }
      } catch {}
    });

    socket.on('message', (data) => {
      try {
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
            markDirty();
            return;
          }
          case 'buy': {
            if (typeof msg.id !== 'string' || !Object.hasOwn(UPGRADES, msg.id)) {
              sendErr(socket, 'bad');
              return;
            }
            try {
              const ret = sim.buyUpgrade(S, msg.id);
              collectEvents(ret);
              if (ret !== false) markDirty();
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
            markDirty();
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
      } catch {}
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
    if (typeof msg.id !== 'string' || !ID_RE.test(msg.id) || Object.hasOwn(Object.prototype, msg.id)) {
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

    let away = 0;
    const previousEmptySince = emptySince;
    if (players.size === 0 && emptySince != null) {
      const seconds = (now() - emptySince) / 1000;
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
      if (away > 0) void requestSave(); // persist consumed coins at once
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

    players.set(pid, { socket, pending: [] });
    socket._playerId = pid;
    startLoop();
    const viewed = tryView();
    if (!viewed.ok) {
      // Undo the join so the client can retry cleanly on a fresh join.
      players.delete(pid);
      socket._playerId = null;
      if (away === 0) emptySince = previousEmptySince;
      if (players.size === 0 && emptySince === null) emptySince = now();
      try {
        const ret = typeof sim.removePlayer === 'function' ? sim.removePlayer(S, pid) : undefined;
        collectEvents(ret);
      } catch {}
      if (players.size === 0) stopLoop();
      try { socket.close(1011, 'view'); } catch {}
      return;
    }
    sendJson(socket, { t: 'welcome', v: PROTOCOL, you: pid, S: viewed.view, away });
  }

  const pingTimer = setInterval(() => {
    try {
      for (const socket of [...allSockets]) {
        if (socket.readyState !== WebSocket.OPEN) continue;
        if (!socket._isAlive) {
          try { socket.terminate(); } catch {}
          continue;
        }
        socket._isAlive = false;
        try { socket.ping(); } catch {}
      }
    } catch {}
  }, PING_INTERVAL_MS);

  httpServer.on('upgrade', (req, socket, head) => {
    try {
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
    } catch {}
  });

  await new Promise((resolve, reject) => {
    const onError = (err) => reject(err);
    httpServer.once('error', onError);
    httpServer.listen(port, host, () => {
      httpServer.removeListener('error', onError);
      httpServer.on('error', (err) => log('http', `server error: ${err?.message || err}`));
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
      // Save first: a stalled HTTP request must not prevent the save.
      let saveOk = true;
      if (dirty || saveInFlight) {
        saveOk = await requestSave({ shutdown: true });
      }
      for (const socket of [...allSockets]) {
        try { socket.terminate(); } catch {}
      }
      allSockets.clear();
      players.clear();
      await new Promise((resolve) => {
        try { wss.close(() => resolve()); } catch { resolve(); }
      });
      if (httpServer.listening) {
        await new Promise((resolve) => {
          try { httpServer.close(() => resolve()); } catch { resolve(); }
          try { httpServer.closeAllConnections?.(); } catch {}
        });
      }
      if (!saveOk) {
        log('shutdown-save', 'final save failed during shutdown', { force: true });
        throw new Error('save failed during shutdown');
      }
    })();
    return closePromise;
  }

  return { port: actualPort, close };
}

export default createGameServer;
