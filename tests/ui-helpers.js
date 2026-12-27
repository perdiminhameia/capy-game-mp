import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { WebSocketServer } from '../vendor/ws/wrapper.mjs';
import { early } from './fixtures.js';
import { PROTOCOL } from '../shared/config.js';
import { launch } from '../scripts/pw.mjs';

export async function setup() {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
  const server = http.createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(req.url.split('?')[0]);
      const file = path === '/' ? 'client/index.html' : path.startsWith('/shared/') ? path.slice(1) : 'client' + path;
      const data = await readFile(join(process.cwd(), file));
      res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
      res.end(data);
    } catch { res.writeHead(404); res.end(); }
  });
  const wss = new WebSocketServer({ server, path: '/ws' });
  const messages = [];
  let socket, state;
  let respondToPing = true;
  wss.on('connection', ws => {
    socket = ws;
    ws.on('message', bytes => {
      const message = JSON.parse(bytes);
      messages.push(message);
      if (message.t === 'join') {
        state = early();
        state.wallet = 1000;
        state.players = { [message.id]: { ...state.players.p1, id: message.id, name: message.name, color: message.color } };
        ws.send(JSON.stringify({ t: 'welcome', v: PROTOCOL, you: message.id, S: state, away: 0 }));
      }
      if (message.t === 'move' && state?.players[Object.keys(state.players)[0]]) Object.assign(state.players[Object.keys(state.players)[0]], message);
      if (message.t === 'ping' && respondToPing) ws.send(JSON.stringify({ t: 'pong', n: message.n }));
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launch('webkit');
  const context = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.evaluate(() => { HTMLCanvasElement.prototype.setPointerCapture = function () {}; });
  return {
    page, messages, errors,
    get state() { return state; },
    set respondToPing(value) { respondToPing = value; },
    get socket() { return socket; },
    snap(events = [], steps = 2) { state.time = Math.round((state.time + steps / 24) * 100) / 100; socket.send(JSON.stringify({ t: 'snap', S: state, ev: events })); },
    async join(name = 'Ana') {
      await page.locator('#name').fill(name);
      await page.locator('#join button[type=submit]').click();
      await page.waitForFunction(() => !document.querySelector('#game').hidden);
      await page.waitForTimeout(100);
    },
    async close() {
      await context.close();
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
