// HTTP (the client's files and the rooms API), WebSocket connections, and starting and closing the whole server.
import http from 'node:http';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { WebSocketServer, WebSocket } from '../vendor/ws/wrapper.mjs';
import { PROTOCOL, COLORS, MAX_ROOMS, MAX_PLAYERS } from '../shared/config.js';
import { isPlainObject, isFiniteNumber, roomPlace, sendJson } from './room.js';
import { createRooms, isRoomCode, roomName } from './rooms.js';

const PING_INTERVAL_MS = 5_000;
const LOG_THROTTLE_MS = 10_000;
// The terminal is read by the person who runs the game: kinds of messages as they see them.
const LOG_LABELS = {
  load: 'dados', save: 'dados', 'save-backup': 'dados', 'shutdown-save': 'dados', sync: 'dados',
  rooms: 'salas', http: 'rede', alert: 'aviso', 'sim-step': 'jogo', 'sim-view': 'jogo',
};
const MAX_BODY_BYTES = 1024;
const BODY_TIMEOUT_MS = 5_000;
const ANSWER_TIMEOUT_MS = 1_000;
export const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const CONTROL_RE = /[\u0000-\u001F\u007F-\u009F]/;
const DELETE_PATH_RE = /^\/api\/rooms\/([^/]*)\/delete$/;
const API_STATUS = { bad: 400, origin: 403, first: 403, code: 403, room: 404, max: 409, busy: 409, wait: 429, save: 500 };

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.webp': 'image/webp',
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

// Browsers name the page a request comes from; only our own pages may talk to us. Other programs send no Origin.
function foreignOrigin(req) {
  const { origin, host } = req.headers;
  if (!origin) return false;
  try {
    return !host || new URL(origin).host !== host;
  } catch {
    return true;
  }
}

// The network address a request comes from: an IPv4 address looks the same on a socket that also takes IPv6.
function addressOf(req) {
  return String(req.socket.remoteAddress ?? 'unknown').replace(/^::ffff:/i, '');
}

// The body, or null when it is too long, too slow or cut off.
function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    const done = (body) => {
      clearTimeout(timer);
      req.off('data', onData);
      resolve(body);
    };
    const onData = (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) done(null);
      else chunks.push(chunk);
    };
    const timer = setTimeout(done, BODY_TIMEOUT_MS, null);
    req.on('data', onData);
    req.once('end', () => done(Buffer.concat(chunks)));
    req.once('error', () => done(null));
    req.once('close', () => done(null));
  });
}

export function answer(req, res, status, body, headers = {}) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(text),
    ...(req.complete ? {} : { Connection: 'close' }), // don't wait for a body nobody wants
    ...headers,
  });
  res.end(text);
}
export const refuse = (req, res, refusal) => answer(req, res, API_STATUS[refusal.error], refusal);

// The JSON object a POST brings, or null after refusing it.
export async function readPost(req, res) {
  const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  let error = null;
  let body = null;
  if (foreignOrigin(req)) error = 'origin';
  else if (type !== 'application/json' || Number(req.headers['content-length']) > MAX_BODY_BYTES) error = 'bad';
  else {
    try {
      body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await readBody(req) ?? undefined));
    } catch {}
    if (!isPlainObject(body)) error = 'bad';
  }
  if (!error) return body;
  refuse(req, res, { error });
  return null;
}

// The safety copy a phone keeps of its own things (client/keep.js). Safari erases what pages store after a week without a visit, but
// not a cookie that a server set. The copy goes back to the phone at once: nothing of it stays here, and nobody else can read it.
export const KEEP_PATH = '/api/keep';
const KEEP_RE = /^[A-Za-z0-9_-]{1,900}$/;
const KEEP_SECONDS = 365 * 24 * 60 * 60;
export async function handleKeep(req, res, { secure }) {
  if (req.method === 'GET') {
    const found = /(?:^|;\s*)keep=([^;]*)/.exec(req.headers.cookie ?? '')?.[1];
    answer(req, res, 200, { data: KEEP_RE.test(found ?? '') ? found : null });
    return;
  }
  if (req.method !== 'POST') {
    answer(req, res, 405, { error: 'bad' }, { Allow: 'GET, POST' });
    return;
  }
  const body = await readPost(req, res);
  if (!body) return;
  if (typeof body.data !== 'string' || !KEEP_RE.test(body.data)) refuse(req, res, { error: 'bad' });
  else answer(req, res, 200, {}, { 'Set-Cookie': `keep=${body.data}; Path=${KEEP_PATH}; Max-Age=${KEEP_SECONDS}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}` });
}

// Sends what a room operation came to. Ends when the answer is on its way or nobody waits for it any more.
export async function answerResult(req, res, status, result) {
  if (req.socket.destroyed) return;
  const sent = new Promise((resolve) => { res.once('finish', resolve); res.once('close', resolve); });
  if (result.error) refuse(req, res, result);
  else answer(req, res, status, result);
  await sent;
}

function sendErr(socket, code) {
  sendJson(socket, { t: 'err', code });
}
// Says why there is no way in, and closes the socket.
export function turnAway(socket, refusal) {
  const { error: code, ...more } = refusal;
  sendJson(socket, { t: 'err', code, ...more });
  try { socket.close(1008, code); } catch {}
}
// What a room answered instead of taking a player in.
export function refuseJoin(socket, refusal) {
  if (refusal.error === 'bad') sendErr(socket, 'bad');
  else if (refusal.error === 'view') { try { socket.close(1011, 'view'); } catch {} }
  else turnAway(socket, refusal);
}

// options.openSite: what the public server (public.js) does differently, asked for before anything else happens:
// openSite({dataDir, clientDir, sim, now, mono, fsp, createLog}) -> {
//   rooms: {shutdown() -> Promise<boolean>},
//   request(req, res, track) -> Promise<boolean>: asked first about every request; true: answered. track: close() waits for it
//   paths: {asked: file}, pages: {file: (text) -> {text, headers}}: files under other names, or changed on their way
//   refuseSocket(req) -> null | {status, body}, connected(socket, req), mayTalk(socket) -> boolean,
//   join(socket, {id, name, color, look, patches, room, open, known}) -> Promise, playerNames, wsOptions, rawAnswer(status, body) -> string }
// At home there is none.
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
  const lan = typeof options.lan === 'function' ? options.lan : () => null;
  const injectedLogger = options.logger ?? console;

  // Throttled logging: at most one line per kind per 10 s (mono clock), for every room by itself.
  function createLog(roomId) {
    const lastLogAt = new Map();
    const where = roomId === null ? '' : `sala ${roomId}: `;
    return function log(kind, message, opts = {}) {
      try {
        const t = mono();
        const last = lastLogAt.get(kind);
        if (!opts.force && last !== undefined && t - last < LOG_THROTTLE_MS) return;
        lastLogAt.set(kind, t);
        const text = `${LOG_LABELS[kind] ?? kind}: ${where}${message}`;
        if (typeof injectedLogger === 'function') injectedLogger(text);
        else if (injectedLogger && typeof injectedLogger.error === 'function') injectedLogger.error(text);
        else console.error(text);
      } catch {}
    };
  }
  const log = createLog(null);

  if (!sim || typeof sim.createState !== 'function') {
    throw new Error('createGameServer requires a sim with createState()');
  }
  const site = await options.openSite?.({ dataDir, clientDir, sharedDir, sim, now, mono, fsp, createLog });
  const rooms = site?.rooms ?? await createRooms({ dataDir, sim, now, mono, fsp, createLog });
  let shuttingDown = false;

  // ---- Static files --------------------------------------------------------
  const fileCache = new Map();

  async function handleStatic(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Não permitido');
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
      res.end('Endereço inválido');
      return;
    }
    if (decoded.includes('\0') || decoded.includes('\\')) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Página não encontrada');
      return;
    }
    const segments = decoded.split('/');
    if (segments.some((seg) => seg === '..' || seg === '.' || (seg.length > 0 && seg.startsWith('.')))) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Página não encontrada');
      return;
    }

    let cacheControl = 'no-cache';
    let versioned = false;
    if (site?.version && decoded.startsWith('/v/')) {
      const match = /^\/v\/([a-f0-9]+)(\/.*)$/.exec(decoded);
      if (!match || match[2] === '/' || match[2].includes('//') || /\.html?$/i.test(match[2]) || /^\/(?:api|admin|healthz|ws)(?:\/|$)/.test(match[2])) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Página não encontrada');
        return;
      }
      versioned = true;
      decoded = match[2];
      if (match[1] === site.version) cacheControl = 'public, max-age=31536000, immutable';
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
        res.end('Página não encontrada');
        return;
      }
    } else {
      root = clientDir;
      rel = (versioned ? undefined : site?.paths[decoded]) ?? decoded;
      if (rel.endsWith('/')) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Página não encontrada');
        return;
      }
    }

    const abs = path.resolve(root, '.' + rel);
    if (abs !== root && !abs.startsWith(root + path.sep)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Página não encontrada');
      return;
    }

    let stat;
    try {
      stat = await fsp.stat(abs);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Página não encontrada');
      return;
    }
    if (!stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Página não encontrada');
      return;
    }

    const ext = path.extname(abs).toLowerCase();
    const etag = `"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
    const edit = root === clientDir ? site?.pages[path.relative(clientDir, abs)] : undefined;
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag, 'Cache-Control': cacheControl });
      res.end();
      return;
    }

    let entry = fileCache.get(abs);
    if (!entry || entry.mtimeMs !== stat.mtimeMs || entry.size !== stat.size) {
      let raw = await fsp.readFile(abs);
      const edited = edit?.(raw.toString('utf8'));
      if (edited) raw = Buffer.from(edited.text);
      entry = {
        mtimeMs: stat.mtimeMs,
        size: stat.size,
        // an edited page also changes with what was put into it
        etag: edited ? `"${createHash('sha256').update(JSON.stringify(edited)).digest('hex').slice(0, 32)}"` : etag,
        headers: edited?.headers,
        raw,
        gz: GZIP_EXTS.has(ext) ? zlib.gzipSync(raw) : null,
      };
      fileCache.set(abs, entry);
    }
    if (edit && req.headers['if-none-match'] === entry.etag) {
      res.writeHead(304, { ETag: entry.etag, 'Cache-Control': 'no-cache', ...entry.headers });
      res.end();
      return;
    }

    const acceptGzip = String(req.headers['accept-encoding'] || '')
      .split(',')
      .some((part) => part.trim().toLowerCase().startsWith('gzip'));
    const useGzip = Boolean(entry.gz && acceptGzip);
    const body = useGzip ? entry.gz : entry.raw;

    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': cacheControl,
      ETag: entry.etag,
      'Content-Length': body.length,
      ...entry.headers,
    };
    if (useGzip) {
      headers['Content-Encoding'] = 'gzip';
      headers.Vary = 'Accept-Encoding';
    }
    res.writeHead(200, headers);
    if (req.method === 'HEAD') res.end();
    else res.end(body);
  }

  // ---- Rooms API -------------------------------------------------------------
  const answering = new Set(); // close() lets these finish
  async function track(work) {
    answering.add(work);
    try { await work; } finally { answering.delete(work); }
  }

  // Makes a room (id null) or deletes one.
  async function changeRooms(req, res, body, id) {
    const name = roomName(body.name), place = roomPlace(body.place);
    let result = { error: 'bad' };
    if (id !== null) {
      if (isRoomCode(body.code ?? null)) result = await rooms.remove(id, addressOf(req), body.code);
    } else if (name !== null && place !== null && isRoomCode(body.code)) result = await rooms.make(name, body.code, place);
    await answerResult(req, res, id !== null ? 200 : 201, result);
  }

  // Returns false when the path is not one of the API's.
  async function handleApi(req, res) {
    const pathname = String(req.url || '').split('?')[0];
    if (pathname === KEEP_PATH) {
      await handleKeep(req, res, { secure: false }); // at home pages come over plain http
      return true;
    }
    const deleting = DELETE_PATH_RE.exec(pathname);
    if (pathname !== '/api/rooms' && !deleting) return false;

    if (!deleting && (req.method === 'GET' || req.method === 'HEAD')) {
      answer(req, res, 200, {
        max: MAX_ROOMS,
        rooms: rooms.list().map((room) => ({
          id: room.id, name: room.name, locked: room.code !== null,
          players: room.playerCount, places: MAX_PLAYERS, first: room.id === 'first', place: room.place,
        })),
      });
      return true;
    }
    if (req.method !== 'POST') {
      answer(req, res, 405, { error: 'bad' }, { Allow: deleting ? 'POST' : 'GET, HEAD, POST' });
      return true;
    }

    const body = await readPost(req, res);
    if (!body) return true;
    await track(changeRooms(req, res, body, deleting?.[1] ?? null));
    return true;
  }

  async function handleRequest(req, res) {
    if (!(await (site ? site.request(req, res, track) : handleApi(req, res)))) await handleStatic(req, res);
  }

  function onRequest(req, res) {
    handleRequest(req, res).catch(() => {
      try {
        if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Algo deu errado. Tente de novo.');
      } catch {}
    });
  }
  const httpServer = http.createServer({ requireHostHeader: !site }, onRequest); // site.request refuses those itself
  if (site) httpServer.on('checkExpectation', onRequest); // so does it here

  // ---- WebSocket ------------------------------------------------------------
  const allSockets = new Set();

  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, ...site?.wsOptions });

  wss.on('connection', (socket, req) => {
    socket._isAlive = true;
    socket._playerId = null; // set and cleared by the room
    socket._room = null;
    socket._address = addressOf(req);
    allSockets.add(socket);
    site?.connected(socket, req);
    socket.on('pong', () => { socket._isAlive = true; });
    socket.on('error', () => {});
    socket.on('close', () => {
      try {
        allSockets.delete(socket);
        const pid = socket._playerId;
        socket._playerId = null;
        if (pid) socket._room.leave(socket, pid);
      } catch {}
    });

    socket.on('message', (data) => {
      try {
        // Nothing may change after the last save began, and a socket we are closing is not listened to any more.
        if (shuttingDown || socket.readyState !== WebSocket.OPEN) return;
        if (site && !site.mayTalk(socket)) return;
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
        if (!pid && !socket._joining) {
          sendErr(socket, 'bad');
          return;
        }
        if (msg.t === 'ping') {
          if (isFiniteNumber(msg.n)) sendJson(socket, { t: 'pong', n: msg.n });
          else sendErr(socket, 'bad');
          return;
        }
        if (!pid) return; // its room is still being loaded: nothing to do anything with yet
        if (!socket._room.message(pid, msg)) sendErr(socket, 'bad');
      } catch {}
    });
  });

  function lanAddress() {
    try {
      const address = lan();
      return typeof address === 'string' && address ? address : null;
    } catch {
      return null;
    }
  }

  function handleJoin(socket, msg) {
    if (socket._playerId || socket._joining) {
      sendErr(socket, 'bad');
      return;
    }
    if (msg.v !== PROTOCOL) {
      turnAway(socket, { error: 'version' });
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
    if (site) {
      const { room, open, known } = msg; // a room's id, or what the list of open rooms calls it and the ids this phone knows
      if (!site.playerNames.includes(msg.name) || (typeof room === 'string') === (typeof open === 'string')) sendErr(socket, 'bad');
      else site.join(socket, { id: msg.id, name: msg.name, color: msg.color, look: msg.look, patches: msg.patches === true, room, open, known }).catch(() => socket.terminate());
      return;
    }

    const room = rooms.get(msg.room ?? 'first');
    const refused = room ? room.checkCode(socket._address, msg.code) : { error: 'room' };
    if (refused) {
      turnAway(socket, refused);
      return;
    }
    const joined = room.join(socket, { id: msg.id, name: trimmed, color: msg.color, look: msg.look, patches: msg.patches === true });
    if (joined.error) {
      refuseJoin(socket, joined);
      return;
    }

    socket._room = room;
    for (const other of rooms.list()) if (other !== room) other.replace(msg.id); // one phone plays in one room
    sendJson(socket, {
      t: 'welcome', v: PROTOCOL, you: msg.id, S: joined.S, away: joined.away,
      room: { id: room.id, name: room.name, code: room.code }, lan: lanAddress(),
    });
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

  // Before a socket is a WebSocket there is no response object to answer with.
  const rawAnswer = site?.rawAnswer ?? ((status) => `HTTP/1.1 ${status}\r\n\r\n`);
  function turnDown(socket, status, body) {
    try { socket.write(rawAnswer(status, body)); } catch {}
    socket.destroy();
  }
  if (site) { // these answers carry the same headers as all others
    httpServer.on('clientError', (err, socket) => {
      const status = { HPE_HEADER_OVERFLOW: '431 Request Header Fields Too Large', ERR_HTTP_REQUEST_TIMEOUT: '408 Request Timeout' }[err?.code];
      if (socket.writable && !socket._httpMessage?.headersSent) turnDown(socket, status ?? '400 Bad Request');
      else socket.destroy();
    });
    wss.on('wsClientError', (err, socket) => turnDown(socket, '400 Bad Request'));
  }

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const refused = site?.refuseSocket(req);
      if (refused) {
        turnDown(socket, refused.status, refused.body);
        return;
      }
      const pathname = String(req.url || '').split('?')[0].split('#')[0];
      if (pathname !== '/ws') {
        turnDown(socket, '404 Not Found');
        return;
      }
      if (foreignOrigin(req)) {
        turnDown(socket, '403 Forbidden');
        return;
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
      httpServer.on('error', (err) => log('http', `erro no servidor: ${err?.message || err}`));
      resolve();
    });
  });

  const actualPort = httpServer.address().port;

  let closePromise = null;
  async function close() {
    if (closePromise) return closePromise;
    shuttingDown = true;
    closePromise = (async () => {
      clearInterval(pingTimer);
      // Save first: a stalled HTTP request must not prevent the save.
      const saveOk = await rooms.shutdown();
      for (const socket of [...allSockets]) {
        try { socket.terminate(); } catch {}
      }
      allSockets.clear();
      await new Promise((resolve) => {
        try { wss.close(() => resolve()); } catch { resolve(); }
      });
      // Rooms made or deleted are on disk now; whoever asked for it hears so.
      let timer;
      await Promise.race([
        Promise.allSettled([...answering]),
        new Promise((resolve) => { timer = setTimeout(resolve, ANSWER_TIMEOUT_MS); }),
      ]);
      clearTimeout(timer);
      if (httpServer.listening) {
        await new Promise((resolve) => {
          try { httpServer.close(() => resolve()); } catch { resolve(); }
          try { httpServer.closeAllConnections?.(); } catch {}
        });
      }
      if (!saveOk) {
        log('shutdown-save', 'não consegui salvar ao desligar', { force: true });
        throw new Error('save failed during shutdown');
      }
    })();
    return closePromise;
  }

  return { port: actualPort, close };
}

export default createGameServer;
