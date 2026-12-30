// The owner's page: authentication, lockout, status, removal, and the headers on every answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createAdmin } from '../server/admin.js';
// scripts/pw.mjs is imported inside the browser test only, so the access tests also run without Playwright.

const PASSWORD = 'senha-secreta-123';
const SHA256 = createHash('sha256').update(PASSWORD, 'utf8').digest('hex');
const basic = (password, user = 'dono') => `Basic ${Buffer.from(`${user}:${password}`, 'utf8').toString('base64')}`;

const STATUS = { players: 3, maxPlayers: 100, rooms: 5, maxRooms: 5000, activeRooms: 2, sockets: 4, startedAt: 1_700_000_000_000 };
const USAGE = {
  cpu: 0.2,
  memory: { process: 40_000_000, used: 2_000_000_000, total: 8_000_000_000 },
  disk: { used: 10_000_000_000, total: 50_000_000_000 },
  traffic: { month: '2027-01', bytes: 500_000_000, limit: 2_000_000_000_000 },
  warnings: [],
  history: [{ at: 1_700_000_000_000, players: 2, cpu: 0.1 }],
  today: '2027-01-10',
  days: [{ day: '2027-01-08', phones: 4, addresses: 3 }, { day: '2027-01-09', phones: 21, addresses: 9 }, { day: '2027-01-10', phones: 12, addresses: 7 }],
};
const ROOMS = [
  { ref: 'abc123', name: 'Spring do Sol', players: 2, madeAt: 1_700_000_000_000, lastPlayedAt: 1_700_100_000_000 },
  { ref: 'def456', name: 'Spring da Lua', players: 0, madeAt: 1_700_000_000_000, lastPlayedAt: null },
];

async function start(t, options = {}) {
  let removeResult = options.removeResult ?? {};
  const game = {
    status: options.status ?? (() => ({ ...STATUS })),
    list: options.list ?? (() => structuredClone(ROOMS)),
    remove: async (ref) => {
      game.removed.push(ref);
      return typeof removeResult === 'function' ? removeResult(ref) : removeResult;
    },
  };
  game.removed = [];
  const usage = { read: options.readUsage ?? (() => structuredClone(USAGE)) };
  let clock = 1_000_000;
  const admin = createAdmin({
    sha256: SHA256, game, usage,
    mono: () => clock,
    now: () => clock,
    ...(options.adminOptions ?? {}),
  });
  const server = http.createServer((req, res) => {
    admin.handle(req, res, { address: req.headers['x-test-address'] ?? '1.2.3.4' })
      .then((owned) => {
        if (!owned) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Página não encontrada');
        }
      })
      .catch(() => {
        try { if (!res.headersSent) res.writeHead(500); res.end(); } catch {}
      });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return {
    port: server.address().port, game,
    setClock: (value) => { clock = value; },
    advance: (ms) => { clock += ms; },
    setRemoveResult: (value) => { removeResult = value; },
  };
}

function request(port, method, url, { body, headers = {}, address = '1.2.3.4' } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port, method, path: url,
      headers: { 'x-test-address': address, ...headers },
    }, (res) => {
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
const authed = (password = PASSWORD) => ({ Authorization: basic(password) });
const postRemove = (port, body, headers = {}, address) => request(port, 'POST', '/admin/api/remove', {
  body: typeof body === 'string' ? body : JSON.stringify(body),
  headers: { 'Content-Type': 'application/json', ...headers }, address,
});

function assertSecurity(res) {
  const csp = res.headers['content-security-policy'];
  assert.ok(csp, 'CSP header present');
  assert.match(csp, /script-src 'self'/);
  assert.doesNotMatch(/script-src[^;]*/.exec(csp)[0], /unsafe-inline/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.equal(res.headers['referrer-policy'], 'no-referrer');
  assert.match(res.headers['permissions-policy'], /camera=\(\)/);
  assert.match(res.headers['permissions-policy'], /microphone=\(\)/);
  assert.match(res.headers['permissions-policy'], /geolocation=\(\)/);
  assert.equal(res.headers['cache-control'], 'no-store');
}

test('every path below /admin answers nothing without the password', async (t) => {
  const { port } = await start(t);
  for (const [method, url] of [
    ['GET', '/admin'], ['GET', '/admin/'], ['HEAD', '/admin'], ['PUT', '/admin'],
    ['GET', '/admin/admin.js'], ['HEAD', '/admin/admin.js'],
    ['GET', '/admin/api/status'], ['HEAD', '/admin/api/status'], ['POST', '/admin/api/status'],
    ['GET', '/admin/api/status/'], ['POST', '/admin/api/remove'],
    ['GET', '/admin/../'], ['GET', '/admin/%2e%2e/'], ['GET', '/admin/unknown'],
    ['DELETE', '/admin/api/remove'],
  ]) {
    const res = await request(port, method, url);
    assert.equal(res.status, 401, `${method} ${url}`);
    assert.ok(res.headers['www-authenticate'].includes('Basic'));
    assertSecurity(res);
    assert.ok(!res.text.includes(PASSWORD) && !res.text.includes(SHA256), 'no password or hash in the answer');
  }
});

test('a wrong password is 401, the right one opens the page, any user name works', async (t) => {
  const { port } = await start(t);
  assert.equal((await request(port, 'GET', '/admin', { headers: authed('errada') })).status, 401);
  const page = await request(port, 'GET', '/admin', { headers: authed() });
  assert.equal(page.status, 200);
  assert.match(page.headers['content-type'], /text\/html/);
  assert.match(page.text, /<html lang="pt-BR">/);
  assert.match(page.text, /<script src="\/admin\/admin\.js"/);
  assertSecurity(page);
  assert.equal((await request(port, 'GET', '/admin', { headers: authed(PASSWORD, 'qualquer') })).status, 200);
  const head = await request(port, 'HEAD', '/admin', { headers: authed() });
  assert.equal(head.status, 200);
  assert.equal(head.text, '');
  const script = await request(port, 'GET', '/admin/admin.js', { headers: authed() });
  assert.equal(script.status, 200);
  assert.match(script.headers['content-type'], /text\/javascript/);
  assert.match(script.text, /fetch\('\/admin\/api\/status'/);
  assertSecurity(script);
});

test('odd paths and wrong methods still need the password, then answer 404 or 405', async (t) => {
  const { port } = await start(t);
  assert.equal((await request(port, 'GET', '/admin/', { headers: authed() })).status, 404);
  assert.equal((await request(port, 'GET', '/admin/api/status/', { headers: authed() })).status, 404);
  assert.equal((await request(port, 'GET', '/admin/../', { headers: authed() })).status, 404);
  assert.equal((await request(port, 'POST', '/admin', { headers: authed() })).status, 405);
  assert.equal((await request(port, 'GET', '/admin/api/remove', { headers: authed() })).status, 405);
  assert.equal((await request(port, 'POST', '/admin/api/status', { headers: authed() })).status, 405);
  assert.equal((await request(port, 'DELETE', '/admin/admin.js', { headers: authed() })).status, 405);
});

test('paths outside /admin are not owned', async (t) => {
  const { port } = await start(t);
  const res = await request(port, 'GET', '/adminx', { headers: authed() });
  assert.equal(res.status, 404);
  assert.equal(res.text, 'Página não encontrada');
});

test('status answers the game, the usage and the rooms together', async (t) => {
  const { port } = await start(t);
  const res = await request(port, 'GET', '/admin/api/status', { headers: authed() });
  assert.equal(res.status, 200);
  assert.deepEqual(res.json, { game: STATUS, usage: USAGE, rooms: ROOMS });
  assertSecurity(res);
});

test('status failure is a 500 and never mentions secrets', async (t) => {
  const { port } = await start(t, { status: () => { throw new Error('boom'); } });
  const res = await request(port, 'GET', '/admin/api/status', { headers: authed() });
  assert.equal(res.status, 500);
  assert.ok(!res.text.includes(PASSWORD) && !res.text.includes(SHA256));
});

test('removal needs JSON and an Origin that matches the Host', async (t) => {
  const { port, game } = await start(t);
  const url = 'http://127.0.0.1:' + port;
  // no Origin at all
  let res = await postRemove(port, { ref: 'abc123' }, authed());
  assert.equal(res.status, 403);
  assert.deepEqual(res.json, { error: 'origin' });
  // a foreign Origin
  res = await postRemove(port, { ref: 'abc123' }, { ...authed(), Origin: 'http://outro.com' });
  assert.equal(res.status, 403);
  // a foreign Origin on another port
  res = await postRemove(port, { ref: 'abc123' }, { ...authed(), Origin: 'http://127.0.0.1:9999' });
  assert.equal(res.status, 403);
  assert.deepEqual(game.removed, []);
  // the right Origin works
  res = await postRemove(port, { ref: 'abc123' }, { ...authed(), Origin: url });
  assert.equal(res.status, 200);
  assert.deepEqual(res.json, {});
  assert.deepEqual(game.removed, ['abc123']);
});

test('removal refuses bad bodies and maps the game answers', async (t) => {
  const { port, setRemoveResult } = await start(t);
  const origin = 'http://127.0.0.1:' + port;
  const good = { ...authed(), Origin: origin };
  assert.equal((await postRemove(port, '{not json', good)).status, 400);
  assert.equal((await postRemove(port, {}, good)).status, 400);
  assert.equal((await postRemove(port, { ref: '' }, good)).status, 400);
  assert.equal((await postRemove(port, { ref: 42 }, good)).status, 400);
  assert.equal((await postRemove(port, { ref: 'abc123' }, { ...authed(), Origin: origin, 'Content-Type': 'text/plain' })).status, 400);
  setRemoveResult({ error: 'room' });
  assert.deepEqual((await postRemove(port, { ref: 'nope' }, good)).json, { error: 'room' });
  assert.equal((await postRemove(port, { ref: 'nope' }, good)).status, 404);
  setRemoveResult({ error: 'save' });
  assert.equal((await postRemove(port, { ref: 'abc123' }, good)).status, 500);
  assert.deepEqual((await postRemove(port, { ref: 'abc123' }, good)).json, { error: 'save' });
  setRemoveResult(async () => { throw new Error('boom'); });
  assert.equal((await postRemove(port, { ref: 'abc123' }, good)).status, 500);
  setRemoveResult({});
  assert.equal((await postRemove(port, { ref: 'abc123' }, good)).status, 200);
});

test('ten wrong passwords lock only that address for ten minutes', async (t) => {
  const { port, advance } = await start(t);
  for (let i = 0; i < 10; i++) {
    assert.equal((await request(port, 'GET', '/admin', { headers: authed('errada'), address: '9.9.9.9' })).status, 401, `wrong ${i + 1}`);
  }
  // locked: even the right password waits, with a Retry-After
  const locked = await request(port, 'GET', '/admin', { headers: authed(), address: '9.9.9.9' });
  assert.equal(locked.status, 429);
  assert.ok(Number(locked.headers['retry-after']) > 0);
  assertSecurity(locked);
  // another address is not affected
  assert.equal((await request(port, 'GET', '/admin', { headers: authed(), address: '8.8.8.8' })).status, 200);
  // after ten minutes the address is free again
  advance(10 * 60_000 + 1);
  assert.equal((await request(port, 'GET', '/admin', { headers: authed(), address: '9.9.9.9' })).status, 200);
});

test('a missing password header is not a wrong one', async (t) => {
  const { port } = await start(t);
  for (let i = 0; i < 15; i++) {
    assert.equal((await request(port, 'GET', '/admin', { address: '7.7.7.7' })).status, 401);
  }
  assert.equal((await request(port, 'GET', '/admin', { headers: authed(), address: '7.7.7.7' })).status, 200);
});

test('a right password does not clear the count of wrong ones', async (t) => {
  const { port } = await start(t);
  for (let i = 0; i < 9; i++) {
    assert.equal((await request(port, 'GET', '/admin', { headers: authed('errada'), address: '6.6.6.6' })).status, 401);
  }
  // the right password opens the page, but the nine wrong ones still count
  assert.equal((await request(port, 'GET', '/admin', { headers: authed(), address: '6.6.6.6' })).status, 200);
  // the tenth wrong one in ten minutes locks, as in the contract
  assert.equal((await request(port, 'GET', '/admin', { headers: authed('errada'), address: '6.6.6.6' })).status, 401);
  assert.equal((await request(port, 'GET', '/admin', { headers: authed(), address: '6.6.6.6' })).status, 429);
});

test('the lockout table forgets old addresses and stays bounded', async (t) => {
  const { port } = await start(t);
  // Nine wrong ones from the victim, then more than the table holds from other addresses.
  for (let i = 0; i < 9; i++) {
    assert.equal((await request(port, 'GET', '/admin', { headers: authed('errada'), address: 'victim' })).status, 401);
  }
  for (let i = 0; i < 1001; i++) {
    assert.equal((await request(port, 'GET', '/admin', { headers: authed('errada'), address: `10.0.${i >> 8}.${i & 255}` })).status, 401);
  }
  // The victim was forgotten: one more wrong one does not lock, and the right password works.
  assert.equal((await request(port, 'GET', '/admin', { headers: authed('errada'), address: 'victim' })).status, 401);
  assert.equal((await request(port, 'GET', '/admin', { headers: authed(), address: 'victim' })).status, 200);
});

test('without a valid hash there is no admin page', async (t) => {
  const { port } = await start(t, { adminOptions: { sha256: 'not-a-hash' } });
  assert.equal((await request(port, 'GET', '/admin', { headers: authed() })).status, 404);
});

// A browser on the real page: the confirmation survives the 5 s refreshes, names the room, and closes when
// the room is gone; a failed refresh drops "Atualizado agora." beside the old values.
test('the confirmation survives refreshes, names the room, and closes when the room is gone', async (t) => {
  const { launch } = await import('../scripts/pw.mjs');
  const here = path.dirname(new URL(import.meta.url).pathname);
  const roomA = { ref: 'ref-a', name: 'Spring do Sol', players: 2, place: 'summer', madeAt: 1, lastPlayedAt: Date.now() };
  const roomB = { ref: 'ref-b', name: 'Spring da Lua', players: 0, madeAt: 1, lastPlayedAt: null };
  const roomC = { ref: 'ref-c', name: 'Spring da Praia', players: 1, place: 'autumn', madeAt: 1, lastPlayedAt: null };
  let rooms = [roomA, roomB, roomC];
  let failStatus = false;
  let calls = 0;
  const server = http.createServer(async (req, res) => {
    const pathname = String(req.url || '').split('?')[0];
    if (pathname === '/admin') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(await readFile(path.join(here, '..', 'server', 'admin.html')));
    } else if (pathname === '/admin/admin.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
      res.end(await readFile(path.join(here, '..', 'server', 'admin-page.js')));
    } else if (pathname === '/admin/api/status') {
      calls += 1;
      if (failStatus) { res.writeHead(500); res.end(''); return; }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ game: STATUS, usage: USAGE, rooms }));
    } else {
      res.writeHead(404); res.end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const browser = await launch('webkit');
  t.after(async () => {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  });
  const context = await browser.newContext({ viewport: { width: 375, height: 800 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/admin`);
  await page.waitForFunction(() => document.getElementById('playersValue').textContent.includes('de'));
  assert.deepEqual([await page.locator('#phonesToday').innerText(), await page.locator('#addressesToday').innerText()], ['12', '7']);
  assert.deepEqual(await page.locator('#daysBody tr').allInnerTexts(), ['09/01\t21\t9', '08/01\t4\t3'], 'the days before, the newest first');
  assert.match(await page.locator('#rooms li.room[data-ref="ref-c"] .room-meta').textContent(), /^Outono · /);
  await page.screenshot({ path: path.join(here, 'out', 'admin.png'), fullPage: true });
  const waitCalls = async (n) => {
    const deadline = Date.now() + 15_000;
    while (calls < n) {
      assert.ok(Date.now() < deadline, `waiting for status call ${n}, saw ${calls}`);
      await page.waitForTimeout(200);
    }
  };
  const firstRoomRef = () => page.evaluate(() => document.querySelector('#rooms li.room')?.dataset.ref);
  const confirmVisible = () => page.evaluate(() => {
    const confirm = document.querySelector('#rooms .confirm:not([hidden])');
    return confirm ? confirm.textContent : '';
  });

  // Open the confirmation on the first room; it names the room.
  await page.locator('#rooms .room .remove').first().click();
  await page.waitForFunction(() => {
    const confirm = document.querySelector('#rooms .confirm:not([hidden])');
    return confirm && confirm.textContent.includes('Spring do Sol');
  });

  // The server now lists the rooms in another order: two refreshes later the confirmation and its row
  // stay where they were.
  rooms = [roomC, roomB, roomA];
  await waitCalls(calls + 2);
  assert.equal(await firstRoomRef(), 'ref-a');
  assert.match(await confirmVisible(), /Remover "Spring do Sol" mesmo/);

  // The kept row follows the refresh: its text changes while the confirmation stays open.
  roomA.players = 5;
  await waitCalls(calls + 1);
  assert.match(await confirmVisible(), /Remover "Spring do Sol" mesmo/);
  assert.match(await page.evaluate(() => document.querySelector('#rooms li.room .room-meta')?.textContent ?? ''), /^Verão · 5 jogadores · /);

  // Opening another room's confirmation closes the first one, right away.
  await page.locator('#rooms li.room[data-ref="ref-b"] .remove').click();
  await page.waitForFunction(() => {
    const confirms = [...document.querySelectorAll('#rooms .confirm:not([hidden])')];
    return confirms.length === 1 && confirms[0].textContent.includes('Spring da Lua');
  });
  // Cancelling it does not close another at the next refresh: nothing is open any more.
  await page.locator('#rooms li.room[data-ref="ref-b"] .confirm-no').click();
  await waitCalls(calls + 1);
  assert.equal(await confirmVisible(), '');

  // The room is gone: the confirmation closes. (Reopen it first, to check the closing again.)
  await page.locator('#rooms li.room[data-ref="ref-a"] .remove').click();
  await page.waitForFunction(() => document.querySelector('#rooms .confirm:not([hidden])'));
  rooms = [roomB, roomC];
  await waitCalls(calls + 1);
  assert.equal(await firstRoomRef(), 'ref-b');
  assert.equal(await confirmVisible(), '');

  // A failed refresh shows the old-values banner and no longer says "Atualizado agora."
  failStatus = true;
  await waitCalls(calls + 1);
  assert.equal(await page.evaluate(() => document.getElementById('stale').hidden), false);
  assert.equal(await page.evaluate(() => document.getElementById('updated').textContent), '');
  assert.deepEqual(errors, []);
});
