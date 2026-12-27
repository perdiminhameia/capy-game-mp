// The owner's private page: Basic authentication, a lockout per address, the status and removing a room.
// It owns every path that is /admin or starts with /admin/, and answers nothing below it without the password.
import { createHash, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_WRONG = 10; // wrong passwords from one address...
const WINDOW_MS = 10 * 60_000; // ...in 10 minutes...
const LOCK_MS = 10 * 60_000; // ...then 10 minutes without trying
const MAX_ADDRESSES = 1000; // the lockout table is bounded; the least recently wrong address goes first
const MAX_BODY_BYTES = 1024;
const BODY_TIMEOUT_MS = 5_000;
const SHA256_RE = /^[0-9a-fA-F]{64}$/;

// Only own content, no framing, and no unsafe-inline for scripts: the page loads its script from /admin/admin.js.
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
  + "connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// The path as it was asked, decoded a few times like the file server does, so /admin%2f.. is still /admin/..
function decodedPath(req) {
  const raw = String(req.url || '').split('?')[0].split('#')[0] || '/';
  let decoded = raw;
  try {
    for (let i = 0; i < 3; i++) {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    }
  } catch {}
  return decoded;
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

export function createAdmin({ sha256, game, usage, now, mono } = {}) {
  // Without a valid hash there is no admin page at all: nothing here is owned.
  if (typeof sha256 !== 'string' || !SHA256_RE.test(sha256)) {
    return { handle: async () => false };
  }
  const expected = Buffer.from(sha256, 'hex'); // 32 bytes
  const monoImpl = typeof mono === 'function' ? mono : () => Date.now();
  const here = path.dirname(fileURLToPath(import.meta.url));

  // The page and its script, read once and kept; a failure is retried on the next request.
  const fileCache = new Map();
  async function readFileCached(name) {
    let pending = fileCache.get(name);
    if (!pending) {
      pending = fs.readFile(path.join(here, name));
      fileCache.set(name, pending);
      pending.catch(() => { if (fileCache.get(name) === pending) fileCache.delete(name); });
    }
    return pending;
  }

  // ---- lockout ----------------------------------------------------------------
  const tries = new Map(); // address -> { wrongAt: number[], lockedUntil: number }, least recently wrong first
  function touch(address) {
    const entry = tries.get(address);
    if (entry) {
      tries.delete(address);
      tries.set(address, entry);
    }
    return entry;
  }
  function bound() {
    while (tries.size > MAX_ADDRESSES) tries.delete(tries.keys().next().value);
  }
  // True when the address is locked right now. An expired lock forgets the address.
  function isLocked(address, t) {
    const entry = touch(address);
    if (!entry) return false;
    if (entry.lockedUntil > t) return true;
    if (entry.lockedUntil) tries.delete(address);
    return false;
  }
  // Records a wrong password and returns true when this one locked the address.
  function recordWrong(address, t) {
    let entry = touch(address);
    if (!entry) {
      entry = { wrongAt: [], lockedUntil: 0 };
      tries.set(address, entry);
    }
    entry.wrongAt = entry.wrongAt.filter((at) => t - at < WINDOW_MS);
    entry.wrongAt.push(t);
    if (entry.wrongAt.length >= MAX_WRONG) {
      entry.lockedUntil = t + LOCK_MS;
      entry.wrongAt = [];
      bound();
      return true;
    }
    bound();
    return false;
  }

  // The given password, hashed and compared in constant time. No header is not a wrong one.
  function checkPassword(req) {
    const header = req.headers?.authorization;
    const match = typeof header === 'string' ? /^Basic\s+(\S+)$/i.exec(header.trim()) : null;
    if (!match) return 'no-auth';
    let decoded;
    try {
      decoded = Buffer.from(match[1], 'base64').toString('utf8');
    } catch {
      return 'no-auth';
    }
    const colon = decoded.indexOf(':');
    if (colon < 0) return 'no-auth';
    const actual = createHash('sha256').update(decoded.slice(colon + 1), 'utf8').digest();
    return actual.length === expected.length && timingSafeEqual(actual, expected) ? 'ok' : 'wrong';
  }

  // ---- answers ------------------------------------------------------------------
  function securityHeaders(extra = {}) {
    return {
      'Content-Security-Policy': CSP,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
      'Cache-Control': 'no-store',
      ...extra,
    };
  }
  function sendText(req, res, status, text, type = 'text/plain; charset=utf-8', extra = {}) {
    res.writeHead(status, securityHeaders({
      'Content-Type': type,
      'Content-Length': Buffer.byteLength(text),
      ...(req.complete ? {} : { Connection: 'close' }),
      ...extra,
    }));
    if (req.method === 'HEAD') res.end();
    else res.end(text);
  }
  function sendJson(req, res, status, body, extra = {}) {
    const text = JSON.stringify(body);
    res.writeHead(status, securityHeaders({
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(text),
      ...(req.complete ? {} : { Connection: 'close' }),
      ...extra,
    }));
    if (req.method === 'HEAD') res.end();
    else res.end(text);
  }
  const refuse = (req, res, status, body) => sendJson(req, res, status, body);
  const unauthorized = (req, res) => sendText(req, res, 401, 'Senha errada. Tente de novo.',
    'text/plain; charset=utf-8', { 'WWW-Authenticate': 'Basic realm="Capybara Springs", charset="UTF-8"' });
  const locked = (req, res, t, address) => {
    const left = Math.max(1, Math.ceil((tries.get(address)?.lockedUntil - t) / 1000));
    sendText(req, res, 429, 'Muitas tentativas erradas. Espere um pouco e tente de novo.',
      'text/plain; charset=utf-8', { 'Retry-After': String(left) });
  }

  // ---- routes -------------------------------------------------------------------
  async function serveFile(req, res, name, type) {
    let body;
    try {
      body = await readFileCached(name);
    } catch {
      sendText(req, res, 500, 'Algo deu errado. Tente de novo.');
      return;
    }
    res.writeHead(200, securityHeaders({
      'Content-Type': type,
      'Content-Length': body.length,
      ...(req.complete ? {} : { Connection: 'close' }),
    }));
    if (req.method === 'HEAD') res.end();
    else res.end(body);
  }

  async function handleStatus(req, res) {
    if (req.method !== 'GET') {
      sendJson(req, res, 405, { error: 'bad' }, { Allow: 'GET' });
      return;
    }
    try {
      sendJson(req, res, 200, { game: game.status(), usage: usage.read(), rooms: game.list() });
    } catch {
      sendJson(req, res, 500, { error: 'internal' });
    }
  }

  // The JSON object a POST brings, or null after refusing it. A POST without an Origin, or from another site,
  // is refused before the body is even read.
  async function readPost(req, res) {
    const { origin, host } = req.headers;
    let foreign = true;
    if (origin && host) {
      try { foreign = new URL(origin).host !== host; } catch { foreign = true; }
    }
    if (foreign) {
      refuse(req, res, 403, { error: 'origin' });
      return null;
    }
    const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (type !== 'application/json' || Number(req.headers['content-length']) > MAX_BODY_BYTES) {
      refuse(req, res, 400, { error: 'bad' });
      return null;
    }
    let body;
    try {
      body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await readBody(req) ?? undefined));
    } catch {}
    if (!isPlainObject(body) || typeof body.ref !== 'string' || !body.ref) {
      refuse(req, res, 400, { error: 'bad' });
      return null;
    }
    return body;
  }

  async function handleRemove(req, res) {
    if (req.method !== 'POST') {
      sendJson(req, res, 405, { error: 'bad' }, { Allow: 'POST' });
      return;
    }
    const body = await readPost(req, res);
    if (!body) return;
    let result;
    try {
      result = await game.remove(body.ref);
    } catch {
      refuse(req, res, 500, { error: 'save' });
      return;
    }
    if (result?.error === 'room') refuse(req, res, 404, { error: 'room' });
    else if (result?.error) refuse(req, res, 500, { error: 'save' });
    else sendJson(req, res, 200, {});
  }

  async function handle(req, res, { address } = {}) {
    const decoded = decodedPath(req);
    if (decoded !== '/admin' && !decoded.startsWith('/admin/')) return false;

    const addr = typeof address === 'string' && address
      ? address
      : String(req.socket?.remoteAddress ?? 'unknown').replace(/^::ffff:/i, '');
    const t = monoImpl();

    // Authentication comes before everything else below /admin, whatever the path or the method.
    if (isLocked(addr, t)) {
      locked(req, res, t, addr);
      return true;
    }
    const check = checkPassword(req);
    if (check === 'ok') {
      // A right password does not clear the count: ten wrong ones in ten minutes lock, as in the contract.
    } else {
      // The attempt that reaches the limit still answers 401; the lockout answers 429 from now on.
      if (check === 'wrong') recordWrong(addr, t);
      unauthorized(req, res);
      return true;
    }

    if (decoded === '/admin' || decoded === '/admin/admin.js') {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendJson(req, res, 405, { error: 'bad' }, { Allow: 'GET, HEAD' });
        return true;
      }
      await serveFile(req, res,
        decoded === '/admin' ? 'admin.html' : 'admin-page.js',
        decoded === '/admin' ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8');
      return true;
    }
    if (decoded === '/admin/api/status') {
      await handleStatus(req, res);
      return true;
    }
    if (decoded === '/admin/api/remove') {
      await handleRemove(req, res);
      return true;
    }
    sendJson(req, res, 404, { error: 'bad' });
    return true;
  }

  return { handle };
}

export default createAdmin;
