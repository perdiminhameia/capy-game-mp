// The public server (docs/PUBLIC.md): the same game on the internet, with private rooms, limits and nothing typed by anybody.
// `node server/public.js` starts it from the environment; tests use createPublicServer().
import net from 'node:net';
import path from 'node:path';
import fsPromises from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PROTOCOL } from '../shared/config.js';
import { PLAYER_NAMES, ROOM_NAMES } from '../shared/names.js';
import * as realSim from '../shared/sim.js';
import { ID_RE, KEEP_PATH, handleKeep, createGameServer, answer, answerResult, readPost, refuse, refuseJoin, turnAway } from './app.js';
import { roomPlace, sendJson } from './room.js';
import { assets } from './assets.js';
import { readPatiently } from './files.js';
import { LIMITS, clientAddress, createLimits } from './limits.js';
import { createPublicRooms, withoutIds } from './public-rooms.js';

const HOUR = 60 * 60_000;
const USAGE_CLOSE_MS = 1_000;
const ALERT_TIMEOUT_MS = 10_000;
const MAX_IDS = 8;
const HTML = '<html lang="pt-BR">';
const SNAPSHOT_COMPRESSION = {
  threshold: 512,
  zlibDeflateOptions: { level: 1, memLevel: 7 },
  serverMaxWindowBits: 13, // clientMaxWindowBits must stay unset: ws would refuse browsers that don't offer it, like Safari
};

const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Only what this server sends; `script`: a hash of the one inline script a page may have, its import map.
function contentPolicy(origin, script = '') {
  const socket = origin.replace(/^http/, 'ws'); // older Safari does not count it as 'self'
  return `default-src 'none'; script-src 'self'${script && ` '${script}'`}; style-src 'self'; img-src 'self'; font-src 'self'; `
    + `media-src 'self'; manifest-src 'self'; connect-src 'self' ${socket}; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`;
}

// Sends warnings to the owner. A failure is logged without the address: whoever knows it could write there too.
function createAlert(url, log) {
  return async (text) => {
    try {
      const res = await fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: text, signal: AbortSignal.timeout(ALERT_TIMEOUT_MS),
      });
      await res.body?.cancel();
      if (!res.ok) log('alert', `o aviso não foi aceito: resposta ${res.status}`);
    } catch (err) {
      log('alert', `não consegui enviar um aviso: ${err?.name}`);
    }
  };
}

async function prepareDataDir(dataDir, fsp) {
  await fsp.mkdir(dataDir, { recursive: true });
  if (await readPatiently(() => fsp.lstat(path.join(dataDir, 'save.json'))) === null) return;
  const err = new Error('a pasta DATA_DIR tem um save.json: é o progresso da casa de alguém. Escolha outra pasta');
  err.code = 'HOME_DATA';
  throw err;
}

// options: port, host, dataDir, origin, contact, maxOnline, adminSha256, trafficLimitGB, alertUrl, openRooms as in the environment.
// Tests also pass clientDir, sharedDir, sim, now, mono, fs, logger; limits: replacements for LIMITS; tidyEveryMs, retrySaveMs;
// createAdmin, createUsage, alert instead of the real ones. Returns {port, close, game, tidy}.
export async function createPublicServer(options) {
  const { dataDir, origin, contact, maxOnline = 100, adminSha256 = null, alertUrl = null, trafficLimitGB = 2000, openRooms = false } = options;
  const logger = options.logger ?? ((line) => console.error(line));
  const youKey = randomBytes(32);
  let game;
  let usage = null;
  let rooms;
  let limits;
  let checkTimer = null;

  // What the others in a room get to know of a player's id. The key is new at every start, so nobody can try ids out at home.
  const hashOf = (id) => createHmac('sha256', youKey).update(id).digest('hex').slice(0, 24);

  async function openSite({ clientDir, sharedDir, sim, now, mono, fsp, createLog }) {
    await prepareDataDir(dataDir, fsp);
    const table = { ...LIMITS, ...options.limits };
    const log = createLog(null);
    limits = createLimits({ mono, limits: table });
    rooms = await createPublicRooms({
      dataDir, sim, now, mono, fsp, createLog, maxOnline, maxRooms: table.rooms,
      openRooms, openGraceMs: options.openGraceMs, tidyEveryMs: options.tidyEveryMs, retrySaveMs: options.retrySaveMs,
    });
    const { version, modules } = await assets(clientDir, sharedDir, fsp); // trouble with the rooms is told first
    const startedAt = now();
    game = {
      status: () => ({ ...rooms.status(), sockets: limits.sockets, startedAt }),
      list: rooms.list,
      remove: rooms.remove,
    };
    let admin = null;
    if (adminSha256 || alertUrl) {
      const createUsage = options.createUsage ?? (await import('./usage.js')).createUsage;
      const alert = options.alert ?? (alertUrl ? createAlert(alertUrl, log) : () => {});
      usage = await createUsage({ dataDir, trafficLimitGB, game, alert, now, mono, fsp });
    }
    if (adminSha256) {
      const createAdmin = options.createAdmin ?? (await import('./admin.js')).createAdmin;
      admin = await createAdmin({ sha256: adminSha256, game, usage, now, mono });
    }

    const headers = {
      'Content-Security-Policy': contentPolicy(origin),
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    };
    function startPage(html) {
      let text = html.replace(HTML, `<html lang="pt-BR" data-mode="public"${openRooms ? ' data-open-rooms="on"' : ''}>`);
      const base = `/v/${version}`;
      text = text.replace(/(href|src)="\/(icon\.png|style\.css|art\/[^"]+|main\.js)"/g, (_, attr, file) => `${attr}="${base}/${file}"`);
      text = text.replace(/<script type="importmap">([\s\S]*?)<\/script>/, (_, json) => {
        const map = JSON.parse(json);
        for (const key of Object.keys(map.imports)) map.imports[key] = base + map.imports[key];
        map.imports['/shared/'] = base + '/shared/';
        return `<script type="importmap">${JSON.stringify(map)}</script>`;
      });
      const preload = modules.map((url) => `<link rel="modulepreload" href="${base}${url}">`).join('\n');
      text = text.replace('</script>', `</script>\n${preload}`);
      const map = /<script type="importmap">([\s\S]*?)<\/script>/.exec(text)?.[1];
      const script = map === undefined ? '' : `sha256-${createHash('sha256').update(map).digest('base64')}`;
      return { text, headers: { 'Content-Security-Policy': contentPolicy(origin, script) } };
    }
    // Parts between <!--open--> or <!--closed--> and <!--/--> are only true with open rooms, or without them.
    const privacyPage = (html) => ({
      text: html.replace(/<!--(open|closed)-->([\s\S]*?)<!--\/-->/g, (all, when, text) => ((when === 'open') === openRooms ? text : ''))
        .replaceAll('{{CONTACT}}', () => escapeHtml(contact)),
      headers: {},
    });

    async function makeRoom(req, res, body, address) {
      const { name, id } = body, place = roomPlace(body.place);
      let result = { error: 'bad' };
      if (ROOM_NAMES.includes(name) && place !== null && (!openRooms || id === undefined || (typeof id === 'string' && ID_RE.test(id)))) {
        const { seconds, undo } = limits.newRoom(address);
        result = seconds ? { error: 'wait', seconds } : await rooms.make(name, place, openRooms ? id : undefined);
        if (!seconds && result.error) undo();
      }
      await answerResult(req, res, 201, result);
    }

    async function handleApi(req, res, pathname, address, track) {
      if (pathname === KEEP_PATH) {
        await handleKeep(req, res, { secure: true });
        return;
      }
      if (openRooms && pathname === '/api/rooms/open') {
        if (req.method === 'GET') answer(req, res, 200, { rooms: rooms.listOpen() });
        else answer(req, res, 405, { error: 'bad' }, { Allow: 'GET' });
        return;
      }
      const finding = pathname === '/api/rooms/find';
      if ((pathname !== '/api/rooms' && !finding) || (!finding && (req.method === 'GET' || req.method === 'HEAD'))) {
        answer(req, res, 404, { error: 'bad' });
        return;
      }
      if (req.method !== 'POST') {
        answer(req, res, 405, { error: 'bad' }, { Allow: 'POST' });
        return;
      }
      const body = await readPost(req, res);
      if (!body) return;
      if (!finding) {
        await track(makeRoom(req, res, body, address));
        return;
      }
      const { ids } = body;
      const fine = Array.isArray(ids) && ids.length >= 1 && ids.length <= MAX_IDS && ids.every((id) => typeof id === 'string');
      if (fine) answer(req, res, 200, { rooms: rooms.find(ids) });
      else refuse(req, res, { error: 'bad' });
    }

    async function request(req, res, track) {
      for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
      const address = clientAddress(req);
      const seconds = limits.request(address);
      if (seconds) {
        refuse(req, res, { error: 'wait', seconds });
        return true;
      }
      // Node would answer these two by itself, without the headers.
      const status = req.headers.host === undefined && req.httpVersion === '1.1' ? 400 : /^(?!100-continue$)./i.test(req.headers.expect ?? '') ? 417 : null;
      if (status) {
        answer(req, res, status, { error: 'bad' }, { Connection: 'close' });
        return true;
      }
      if (await admin?.handle(req, res, { address })) return true;
      const pathname = String(req.url || '').split('?')[0];
      if (pathname === '/healthz' && (req.method === 'GET' || req.method === 'HEAD')) {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': 2 });
        res.end('ok');
        return true;
      }
      if (pathname !== '/api' && !pathname.startsWith('/api/')) return false;
      await handleApi(req, res, pathname, address, track);
      return true;
    }

    // ---- Sockets -------------------------------------------------------------
    function refuseSocket(req) {
      const address = clientAddress(req);
      const seconds = limits.request(address) || (limits.hasSocketLeft(address) ? 0 : Math.ceil(table.joinWithinMs / 1000));
      return seconds ? { status: '429 Too Many Requests', body: JSON.stringify({ error: 'wait', seconds }) } : null;
    }
    // Whoever does not read makes us keep what we send: that ends here. The phone comes back as after any lost connection.
    const sockets = new Set();
    function cutIfFull(socket) {
      if (socket.bufferedAmount <= table.bufferedBytes && socket._unread <= table.unreadAnswers) return false;
      socket.terminate();
      return true;
    }
    checkTimer = setInterval(() => { for (const socket of sockets) cutIfFull(socket); }, table.checkEveryMs);

    const rawAnswer = (status, body = '') => [
      `HTTP/1.1 ${status}`, 'Connection: close', 'Cache-Control: no-store', `Content-Length: ${Buffer.byteLength(body)}`,
      ...(body ? ['Content-Type: application/json; charset=utf-8'] : []),
      ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`), '', body,
    ].join('\r\n');

    function connected(socket, req) {
      socket._address = clientAddress(req);
      socket._judge = limits.messages();
      socket._unread = 0;
      sockets.add(socket);
      const closed = limits.openSocket(socket._address);
      const timer = setTimeout(() => { if (!socket._playerId) socket.close(1008, 'join'); }, table.joinWithinMs);
      socket.once('close', () => { clearTimeout(timer); sockets.delete(socket); closed(); });
      for (const kind of ['ping', 'pong']) socket.on(kind, () => { mayTalk(socket); }); // these frames count like messages
    }
    function mayTalk(socket) {
      socket._unread = socket.bufferedAmount ? socket._unread + 1 : 0;
      if (cutIfFull(socket)) return false;
      const verdict = socket._judge();
      if (verdict === 'close') socket.close(1008, 'wait');
      return verdict === 'ok';
    }

    async function join(socket, { id, name, color, look, patches, room, open, known }) {
      if (open !== undefined && !openRooms) {
        refuseJoin(socket, { error: 'bad' });
        return;
      }
      const seconds = limits.join(socket._address);
      if (seconds) {
        turnAway(socket, { error: 'wait', seconds });
        return;
      }
      socket._joining = true;
      const joined = await rooms.join({ room, open, known: Array.isArray(known) ? known.slice(0, MAX_IDS) : [] }, socket, { id: hashOf(id), name, color, look, patches }, id);
      socket._joining = false;
      if (joined?.error) refuseJoin(socket, joined);
      else if (joined) {
        usage?.came?.(hashOf(id), socket._address);
        sendJson(socket, { t: 'welcome', v: PROTOCOL, you: hashOf(id), S: joined.S, away: joined.away, room: joined.room, lan: null });
      }
    }

    return {
      rooms, request, refuseSocket, rawAnswer, connected, mayTalk, join, version,
      playerNames: PLAYER_NAMES,
      paths: { '/privacidade': '/privacidade.html' },
      pages: { 'index.html': startPage, 'privacidade.html': privacyPage },
      wsOptions: { perMessageDeflate: SNAPSHOT_COMPRESSION, closeTimeout: table.closeWithinMs },
    };
  }

  async function closeUsage() {
    let timer;
    try {
      await Promise.race([usage?.close(), new Promise((resolve) => { timer = setTimeout(resolve, USAGE_CLOSE_MS); })]);
    } catch {}
    clearTimeout(timer);
  }

  let server;
  try {
    server = await createGameServer({
      port: options.port, host: options.host ?? '127.0.0.1', dataDir, clientDir: options.clientDir, sharedDir: options.sharedDir,
      sim: options.sim ?? realSim, now: options.now, mono: options.mono, fs: options.fs, openSite,
      logger: (line) => logger(withoutIds(line)),
    });
  } catch (err) {
    clearInterval(checkTimer);
    await closeUsage();
    throw err;
  }
  rooms.start(); // not before: a second server started by mistake fails at the port and must not touch anything
  const forgetTimer = setInterval(limits.forget, HOUR);

  let closing = null;
  return {
    port: server.port,
    game,
    tidy: rooms.tidy,
    close() {
      closing ??= (async () => {
        clearInterval(forgetTimer);
        clearInterval(checkTimer);
        const [saved] = await Promise.allSettled([server.close(), closeUsage()]);
        if (saved.status === 'rejected') throw saved.reason;
      })();
      return closing;
    },
  };
}

// ---- The command line ----------------------------------------------------------
// {config} from the environment, or {problems}: everything that is wrong, in the owner's words.
export function readConfig(env) {
  const problems = [];
  const wrong = (text) => { problems.push(text); };
  const whole = (value, min, max) => (/^\d{1,9}$/.test(value) && Number(value) >= min && Number(value) <= max ? Number(value) : null);
  const urlOf = (value) => { try { return new URL(value); } catch { return null; } };

  const dataDir = env.DATA_DIR || '';
  if (!path.isAbsolute(dataDir)) wrong('DATA_DIR precisa ser o caminho completo da pasta dos dados, como /var/lib/capybara');
  const origin = env.PUBLIC_ORIGIN || '';
  if (urlOf(origin)?.protocol !== 'https:' || urlOf(origin).origin !== origin) wrong('PUBLIC_ORIGIN precisa ser o endereço do site, como https://exemplo.com.br, sem barra no fim');
  const contact = env.CONTACT || '';
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(contact)) wrong('CONTACT precisa ser o e-mail que aparece na página de privacidade');
  const port = whole(env.PORT || '8377', 0, 65535);
  if (port === null) wrong('PORT precisa ser um número de 0 a 65535');
  const host = env.HOST || '127.0.0.1';
  if (!net.isIP(host) && host !== 'localhost') wrong('HOST precisa ser um endereço IP, como 127.0.0.1');
  const maxOnline = whole(env.MAX_ONLINE || '100', 1, LIMITS.sockets);
  if (maxOnline === null) wrong(`MAX_ONLINE precisa ser um número de 1 a ${LIMITS.sockets}`);
  const adminSha256 = env.ADMIN_SHA256 ? env.ADMIN_SHA256.toLowerCase() : null;
  if (adminSha256 && !/^[0-9a-f]{64}$/.test(adminSha256)) wrong('ADMIN_SHA256 precisa ser o SHA-256 da senha: 64 caracteres de 0 a 9 e de a até f');
  const trafficLimitGB = /^\d{1,9}(\.\d+)?$/.test(env.TRAFFIC_LIMIT_GB || '2000') ? Number(env.TRAFFIC_LIMIT_GB || 2000) : 0;
  if (!(trafficLimitGB > 0)) wrong('TRAFFIC_LIMIT_GB precisa ser um número maior que zero');
  const openRooms = env.OPEN_ROOMS || 'off';
  if (!['on', 'off'].includes(openRooms)) wrong('OPEN_ROOMS precisa ser on ou off');
  const alertUrl = env.ALERT_URL || null;
  if (alertUrl && !/^https?:$/.test(urlOf(alertUrl)?.protocol)) wrong('ALERT_URL precisa ser um endereço que comece com https://');

  return problems.length ? { problems } : { config: { dataDir, origin, contact, port, host, maxOnline, adminSha256, trafficLimitGB, alertUrl, openRooms: openRooms === 'on' } };
}

async function main() {
  const giveUp = (why) => {
    process.stdout.write(`O Capybara Springs público não abriu: ${withoutIds(why)}\n`);
    process.exit(1);
  };
  const { config, problems } = readConfig(process.env);
  if (problems) giveUp(problems.join('; '));

  let server;
  try {
    server = await createPublicServer(config);
  } catch (err) {
    if (err?.code === 'EADDRINUSE') giveUp(`a porta ${config.port} já está em uso`);
    if (err?.code === 'HOME_DATA' || err?.code === 'ROOMS_UNREADABLE') giveUp(err.message);
    giveUp(`erro inesperado: ${err?.stack || err}`);
  }
  console.log(`O Capybara Springs público está pronto: ${config.origin} (porta ${server.port}, ${server.game.status().rooms} salas)`);

  let shuttingDown = false;
  async function shutdown(code = 0) {
    if (shuttingDown) return; // a second signal must not disturb shutdown
    shuttingDown = true;
    try {
      await server.close();
    } catch {
      console.error('O Capybara Springs não conseguiu salvar antes de fechar. Confira o espaço no disco.');
      process.exit(1);
    }
    process.exit(code);
  }
  // Node would print the error as it is, and errors of the file system name rooms' folders.
  process.on('uncaughtException', (err) => {
    console.error(`erro inesperado: ${withoutIds(String(err?.stack || err))}`);
    void shutdown(1);
  });
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => { void shutdown(); });
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
