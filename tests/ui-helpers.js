import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { WebSocketServer } from '../vendor/ws/wrapper.mjs';
import { beach, early } from './fixtures.js';
import { PROTOCOL, MAX_ROOMS, PLACES, ROOM_NAME_MAX } from '../shared/config.js';
import { launch } from '../scripts/pw.mjs';

// The renderer for a new place is in a separate delivery. Record the client contract independently of its art.
const worldSource = `
export class World {
  constructor(_, place) { this.place = place; window.worldTrace = { built: place, changes: [], resets: [], events: [], shadows: [] }; }
  setPlace(place, layouts) { this.place = place; worldTrace.changes.push(place); worldTrace.layouts = layouts; }
  setLocal() {}
  resize(w, h, dpr) { worldTrace.shadows.push(this.shadowEvery); worldTrace.dpr = dpr; }
  reset() { worldTrace.resets.push(this.place); }
  render(V) { worldTrace.view = V; document.querySelector('#world').style.background = this.place === 'summer' ? 'linear-gradient(#afd8d4 12%, #81c4c5 37%, #f8dfae 38%, #f1d8af)' : 'linear-gradient(#f9ddaa, #a6c091)'; }
  events(list, V) { worldTrace.events.push({ list, place: V.place || 'spring' }); }
  screenOf(x, y, z) { return { x: innerWidth / 2 + x * 17, y: innerHeight / 2 + z * 13, visible: true }; }
}`;

export async function setup({ publicMode = false, openRooms = null, stubWorld = false, welcomeState, sharedRoom = false, browserName = 'webkit', viewport = { width: 375, height: 667 }, storageFails = false } = {}) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
  const defaultRooms = () => ([
    { id: 'first', name: 'Spring Principal', locked: false, players: 0, places: 4, first: true },
    { id: 'ab12cd34', name: 'Spring do Leo', locked: true, players: 2, places: 4 },
    { id: 'empty1', name: 'Spring vazia', locked: false, players: 0, places: 4 },
  ]);
  let roomsData = publicMode ? [] : defaultRooms();
  let roomCodes = { ab12cd34: '1234' };
  let lan = 'http://192.168.1.20:8377';
  let joinError = null;
  let suppressWelcome = false;
  let forceDelete = null;
  let kept = null, keepFails = false, keepSaves = 0, keepHangs = null;
  let owed = [], hearsGot = true;
  const httpLog = [];
  const readBody = (req) => new Promise((resolve) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString()));
  });
  const sendJson = (res, status, body) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  const server = http.createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(req.url.split('?')[0]);
      if (path === '/api/rooms' && req.method === 'GET') {
        return sendJson(res, 200, { max: MAX_ROOMS, rooms: roomsData.map(({ id, name, locked, players, places, first, place }) => ({ id, name, locked, players, places, first: !!first, place })) });
      }
      if (path === '/api/rooms/open' && openRooms) return sendJson(res, 200, { rooms: openRooms });
      if (path === '/api/rooms/find' && req.method === 'POST' && publicMode) {
        const raw = await readBody(req);
        httpLog.push({ method: 'POST', url: path, body: raw });
        const { ids } = JSON.parse(raw);
        return sendJson(res, 200, { rooms: ids.map(id => roomsData.find(r => r.id === id)).filter(Boolean) });
      }
      if (path === '/api/rooms' && req.method === 'POST') {
        const raw = await readBody(req);
        httpLog.push({ method: 'POST', url: path, body: raw });
        let body;
        try { body = JSON.parse(raw); } catch { return sendJson(res, 400, { error: 'bad' }); }
        const name = typeof body?.name === 'string' ? body.name.trim() : '';
        const code = body?.code ?? null;
        if (!name || name.length > ROOM_NAME_MAX || /[\u0000-\u001f\u007f-\u009f]/.test(name) || (code !== null && !/^\d{4}$/.test(code))) return sendJson(res, 400, { error: 'bad' });
        if (!publicMode && roomsData.length >= MAX_ROOMS) return sendJson(res, 409, { error: 'max' });
        const id = Array.from({ length: publicMode ? 16 : 8 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('');
        if (body.place !== undefined && !Object.hasOwn(PLACES, body.place)) return sendJson(res, 400, { error: 'bad' });
        roomsData.push({ id, name, locked: code !== null, players: 0, places: 4, place: body.place || 'spring' });
        roomCodes[id] = code;
        return sendJson(res, 201, { id });
      }
      if (path === '/api/keep') {
        if (keepFails) return sendJson(res, 503, {});
        if (keepHangs === 'silent') return;
        if (keepHangs === 'halfway') { res.writeHead(200, { 'content-type': 'application/json' }); return res.write('{'); }
        if (req.method === 'GET') return sendJson(res, 200, { data: kept });
        kept = JSON.parse(await readBody(req)).data; keepSaves++;
        return sendJson(res, 200, {});
      }
      const deleteMatch = path.match(/^\/api\/rooms\/([^/]+)\/delete$/);
      if (deleteMatch && req.method === 'POST') {
        const raw = await readBody(req);
        httpLog.push({ method: 'POST', url: path, body: raw });
        if (forceDelete) {
          const forced = forceDelete;
          forceDelete = null;
          return sendJson(res, forced.status, forced.body);
        }
        let body = {};
        try { body = JSON.parse(raw || '{}'); } catch { return sendJson(res, 400, { error: 'bad' }); }
        const room = roomsData.find((r) => r.id === deleteMatch[1]);
        if (!room) return sendJson(res, 404, { error: 'room' });
        if (room.first) return sendJson(res, 403, { error: 'first' });
        if (room.players > 0) return sendJson(res, 409, { error: 'busy' });
        if (room.locked && !/^\d{4}$/.test(body.code ?? '0000')) return sendJson(res, 400, { error: 'bad' });
        if (room.locked && body.code !== roomCodes[room.id]) return sendJson(res, 403, { error: 'code' });
        roomsData = roomsData.filter((r) => r.id !== room.id);
        delete roomCodes[room.id];
        return sendJson(res, 200, {});
      }
      if (stubWorld && path === '/world.js') {
        res.writeHead(200, { 'content-type': 'text/javascript' });
        return res.end(worldSource);
      }
      const file = path === '/privacidade' ? 'client/privacidade.html' : path === '/' ? 'client/index.html' : path.startsWith('/shared/') ? path.slice(1) : 'client' + path;
      const data = await readFile(join(process.cwd(), file));
      res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
      res.end(publicMode && path === '/' ? data.toString().replace('<html lang="pt-BR">', `<html lang="pt-BR" data-mode="public"${openRooms ? ' data-open-rooms="on"' : ''}>`) : data);
    } catch { res.writeHead(404); res.end(); }
  });
  const wss = new WebSocketServer({ server, path: '/ws' });
  const messages = [];
  let socket, state;
  let respondToPing = true;
  const refuse = (ws, message) => { ws.send(JSON.stringify({ t: 'err', ...message })); ws.close(); };
  wss.on('connection', ws => {
    socket = ws;
    ws.on('message', bytes => {
      const message = JSON.parse(bytes);
      messages.push(message);
      if (message.t === 'join') {
        if (suppressWelcome) return;
        if (joinError) return refuse(ws, { code: joinError.code, ...(joinError.seconds !== undefined ? { seconds: joinError.seconds } : {}) });
        const room = roomsData.find((r) => r.id === (message.room || 'first'));
        if (!room) return refuse(ws, { code: 'room' });
        if (room.locked && !message.code) return refuse(ws, { code: 'code' });
        if (room.locked && message.code !== roomCodes[room.id]) return refuse(ws, { code: 'code' });
        if (room.players >= room.places) return refuse(ws, { code: 'full' });
        const first = !sharedRoom || !state;
        if (first) {
          // A room that began at the beach is welcomed there.
          state = welcomeState?.() ?? (room.place === 'summer' ? { ...beach(), open: ['summer'] } : early());
          if (!welcomeState) state.wallet = 1000;
        }
        const template = Object.values(state.players)[0];
        if (first) state.players = {};
        ws.pid = message.id;
        state.players[message.id] = { ...template, id: message.id, name: message.name, color: message.color, look: message.look, jobs: 0, pay: [...owed] };
        ws.send(JSON.stringify({ t: 'welcome', v: PROTOCOL, you: message.id, S: state, away: 0, room: { id: room.id, name: room.name, code: room.locked ? roomCodes[room.id] : null }, lan }));
      }
      if (message.t === 'move' && state?.players[ws.pid] && message.in === (state.place || 'spring')) Object.assign(state.players[ws.pid], message);
      if (message.t === 'got' && hearsGot) { owed = owed.filter((p) => !message.n.includes(p.n)); for (const p of Object.values(state.players)) if (p.pay) p.pay = p.pay.filter(({ n }) => !message.n.includes(n)); }
      if (message.t === 'ping' && respondToPing) ws.send(JSON.stringify({ t: 'pong', n: message.n }));
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launch(browserName), errors = [];
  async function another() {
    const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true });
    await context.addInitScript(({ storageFails }) => {
      HTMLCanvasElement.prototype.setPointerCapture = function () {};
      if (storageFails) Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('storage disabled'); } });
    }, { storageFails });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    // Non-2xx API answers (409/403 the client handles itself) are expected.
    page.on('console', message => { if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) errors.push(message.text()); });
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    return page;
  }
  const page = await another();
  return {
    page, another, messages, errors, httpLog,
    get state() { return state; },
    set state(value) { state = value; },
    set respondToPing(value) { respondToPing = value; },
    get socket() { return socket; },
    get rooms() { return roomsData; },
    setRooms(value) { roomsData = value; },
    get roomCodes() { return roomCodes; },
    get lan() { return lan; },
    set lan(value) { lan = value; },
    set suppressWelcome(value) { suppressWelcome = value; },
    get joinError() { return joinError; },
    set joinError(value) { joinError = value; },
    get forceDelete() { return forceDelete; },
    set forceDelete(value) { forceDelete = value; },
    get kept() { return kept; },
    set kept(value) { kept = value; },
    get keepSaves() { return keepSaves; },
    set keepFails(value) { keepFails = value; },
    set keepHangs(value) { keepHangs = value; },
    // what the server owes the local player; without `hearsGot` it goes on offering it
    set owed(value) { owed = value; if (state) Object.values(state.players)[0].pay = [...value]; },
    get owed() { return owed; },
    set hearsGot(value) { hearsGot = value; },
    snap(events = [], steps = 2) {
      state.time = Math.round((state.time + steps / 24) * 100) / 100;
      const bytes = JSON.stringify({ t: 'snap', S: state, ev: events });
      for (const ws of sharedRoom ? wss.clients : [socket]) if (ws.readyState === 1 && ws.pid) ws.send(bytes);
    },
    async join(name = 'Ana', target = page) {
      await target.locator('#name').fill(name);
      await target.locator('#join button[type=submit]').click();
      await target.waitForFunction(() => !document.querySelector('#game').hidden);
      await target.waitForTimeout(100);
    },
    async close() {
      await browser.close();
      for (const client of wss.clients) client.terminate();
      await new Promise(resolve => wss.close(resolve));
      await new Promise(resolve => server.close(resolve));
    },
  };
}
export async function pointer(page, type, x, y, id = 1, target = '#world') {
  await page.locator(target).dispatchEvent(type, { pointerId: id, pointerType: 'touch', bubbles: true, clientX: x, clientY: y, buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1 });
}
