// The public server from the outside: pages, headers, the API, limits, names, secrets, the owner's part, and the command line.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PROTOCOL } from '../shared/config.js';
import { PLAYER_NAMES, ROOM_NAMES } from '../shared/names.js';
import * as realSim from '../shared/sim.js';
import { createPublicServer, readConfig } from '../server/public.js';
import {
  ORIGIN, CONTACT, NAME, ROOM, createSim, sleep, within, until, tempDir, readJson, exists, start, request, from, post, make, find, refOf, connect,
  join, enter, refusal, hookedFs, failure, writeRoom, saveOf, allFiles,
} from './public-helpers.js';

const SECURITY = ['content-security-policy', 'x-content-type-options', 'referrer-policy', 'permissions-policy'];
const root = fileURLToPath(new URL('..', import.meta.url));

// Sends raw bytes and returns all that comes back until the server hangs up.
const raw = (port, text) => within(new Promise((resolve, reject) => {
  let answer = '';
  const socket = net.connect(port, '127.0.0.1', () => socket.write(text));
  socket.on('data', (chunk) => { answer += chunk; });
  socket.on('error', reject);
  socket.on('close', () => resolve(answer));
}), 3000, 'raw answer');
const upgrade = (url = '/ws', more = '') => `GET ${url} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n`
  + `Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n${more}\r\n`;

// A client folder of our own: the privacy page belongs to another part of the project.
async function clientFolder(files = {}) {
  const dir = await tempDir();
  const all = { 'index.html': await fs.readFile(path.join(root, 'client', 'index.html'), 'utf8'), 'app.js': 'export {};\n', ...files };
  for (const [name, text] of Object.entries(all)) await fs.writeFile(path.join(dir, name), text);
  return dir;
}

// ---------------------------------------------------------------------------
// Pages and headers
// ---------------------------------------------------------------------------

test('the start page is in public mode and allows its import map by hash', async (t) => {
  const { port } = await start(t, { clientDir: await clientFolder() });
  for (const url of ['/', '/index.html', '/%69ndex.html', '//index.html', '/?room=abcdefgh12345678']) {
    const res = await request(port, 'GET', url);
    assert.equal(res.status, 200, url);
    assert.ok(res.text.includes('<html lang="pt-BR" data-mode="public">'), url);
    const map = /<script type="importmap">(.*?)<\/script>/s.exec(res.text)[1];
    const hash = createHash('sha256').update(map).digest('base64');
    assert.ok(res.headers['content-security-policy'].includes(`script-src 'self' 'sha256-${hash}';`), res.headers['content-security-policy']);
  }
  const first = await request(port, 'GET', '/', { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(first.headers['content-encoding'], 'gzip');
  const unchanged = await request(port, 'GET', '/', { headers: { 'If-None-Match': first.headers.etag } });
  assert.equal(unchanged.status, 304);
  assert.equal(unchanged.headers['content-security-policy'], first.headers['content-security-policy'], 'a 304 replaces the headers of the kept page');
});

test('the privacy page names the contact, escaped, and changes with it', async (t) => {
  const clientDir = await clientFolder({ 'privacidade.html': '<a href="mailto:{{CONTACT}}">{{CONTACT}}</a>' });
  const contact = `a&"'<b>$&@x.org`;
  const { port } = await start(t, { clientDir, contact });
  const escaped = 'a&#38;&#34;&#39;&#60;b&#62;$&#38;@x.org';
  const page = await request(port, 'GET', '/privacidade');
  assert.equal(page.text, `<a href="mailto:${escaped}">${escaped}</a>`);
  assert.match(page.headers['content-type'], /^text\/html/);
  assert.equal((await request(port, 'GET', '/privacidade.html')).text, page.text);
  const { port: other } = await start(t, { clientDir });
  const changed = await request(other, 'GET', '/privacidade', { headers: { 'If-None-Match': page.headers.etag } });
  assert.equal(changed.status, 200, 'the file is the same, the page is not');
  assert.ok(changed.text.includes(CONTACT));
});

test('every answer has the security headers', async (t) => {
  const clientDir = await clientFolder();
  let broken = false;
  const { port } = await start(t, { clientDir, fs: hookedFs((name, file) => { if (broken && file.endsWith('app.js')) throw failure('EIO', file); }) });
  const check = (label, headers, status, expected) => {
    assert.equal(status, expected, label);
    for (const name of SECURITY) assert.ok(headers[name], `${label}: ${name}`);
    assert.match(headers['content-security-policy'], /default-src 'none'.*frame-ancestors 'none'/, label);
    assert.ok(!/unsafe|\*/.test(headers['content-security-policy']), label);
    assert.match(headers['permissions-policy'], /camera=\(\), microphone=\(\), geolocation=\(\)/);
  };
  const { etag } = (await request(port, 'GET', '/shared/config.js')).headers;
  for (const [method, url, status, more] of [
    ['GET', '/', 200], ['GET', '/shared/config.js', 200], ['GET', '/shared/config.js', 304, { headers: { 'If-None-Match': etag } }], ['HEAD', '/healthz', 200],
    ['GET', '/nothing', 404], ['GET', '/../data/save.json', 404], ['GET', '/%E0%A4%A', 400], ['PUT', '/', 405], ['GET', '/api/rooms', 404], ['PUT', '/api/rooms', 405], ['POST', '/api/rooms', 400],
  ]) {
    const res = await request(port, method, url, more);
    check(`${method} ${url}`, res.headers, res.status, status);
  }
  broken = true;
  const failed = await request(port, 'GET', '/app.js');
  check('a failing disk', failed.headers, failed.status, 500);
  assert.equal(failed.text, 'Algo deu errado. Tente de novo.');
  for (const [label, bytes, status] of [
    ['another path', upgrade('/other'), 404], ['another origin', upgrade('/ws', 'Origin: https://evil.example\r\n'), 403],
    ['a broken handshake', upgrade().replace('Version: 13', 'Version: 1'), 400], ['no HTTP', 'hello\r\n\r\n', 400],
    ['an expectation', 'GET / HTTP/1.1\r\nHost: x\r\nExpect: foo\r\n\r\n', 417], ['no Host', 'GET / HTTP/1.1\r\n\r\n', 400],
    ['too much', `GET / HTTP/1.1\r\nHost: x\r\nX: ${'x'.repeat(20_000)}\r\n\r\n`, 431],
  ]) {
    const lines = (await raw(port, bytes)).split('\r\n');
    const headers = Object.fromEntries(lines.slice(1).map((line) => line.split(': ')).map(([name, ...value]) => [name.toLowerCase(), value.join(': ')]));
    check(label, headers, Number(lines[0].split(' ')[1]), status);
  }
  assert.match(await raw(port, 'GET /healthz HTTP/1.0\r\n\r\n'), /^HTTP\/1.1 200 /, 'HTTP/1.0 has no Host');
  assert.equal((await post(port, '/api/rooms', { name: ROOM }, { Expect: '100-continue' })).status, 201);
  const health = await request(port, 'GET', '/healthz');
  assert.deepEqual([health.status, health.text], [200, 'ok']);
  assert.equal((await connect(port, { Origin: `http://127.0.0.1:${port}` })).ws.readyState, 1, 'and our own page gets in');
});

// ---------------------------------------------------------------------------
// The API
// ---------------------------------------------------------------------------

test('making and finding rooms; nobody can list or delete them', async (t) => {
  const { port, dataDir } = await start(t);
  const id = await make(port, ROOM_NAMES[3]);
  assert.deepEqual(await find(port, id), [{ id, name: ROOM_NAMES[3], players: 0, places: 4, place: 'spring' }]);
  const other = await make(port);
  assert.deepEqual((await find(port, other, 'abcdefgh12345678', id)).map((room) => room.id), [other, id], 'in the order asked');
  const { madeAt, ...info } = await readJson(dataDir, 'rooms', id, 'room.json');
  assert.match(info.layouts.summer, /^\d+\.\d+$/); delete info.layouts;
  assert.deepEqual(info, { version: 1, id, name: ROOM_NAMES[3], code: null });
  for (const [method, url] of [['GET', '/api/rooms'], ['HEAD', '/api/rooms'], ['POST', `/api/rooms/${id}/delete`], ['GET', '/api/rooms/find/x'], ['GET', '/api']]) {
    const res = await request(port, method, url, { headers: { 'Content-Type': 'application/json' }, body: method === 'POST' ? '{}' : undefined });
    assert.equal(res.status, 404, `${method} ${url}`);
    assert.ok(!res.text.includes(id) && !res.text.includes(other));
  }
  assert.equal((await request(port, 'GET', '/api/rooms/find')).status, 405);
  assert.equal((await find(port, id, other)).length, 2);
});

test('malformed requests and names outside the list make nothing', async (t) => {
  const { port, game } = await start(t);
  for (const body of [{}, { name: 'Casa da Ana' }, { name: ` ${ROOM}` }, { name: [ROOM] }, { name: NAME }, [], 'x', '{"name":', { name: ROOM, more: 'x'.repeat(1100) }]) {
    const res = await post(port, '/api/rooms', body);
    assert.deepEqual([res.status, res.json], [400, { error: 'bad' }], JSON.stringify(body).slice(0, 50));
  }
  for (const ids of [undefined, [], 'abc', [1], [null], Array(9).fill('abcdefgh12345678'), { 0: 'x', length: 1 }]) {
    assert.equal((await post(port, '/api/rooms/find', { ids })).status, 400, JSON.stringify(ids));
  }
  assert.equal((await post(port, '/api/rooms', { name: ROOM }, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await post(port, '/api/rooms', { name: ROOM }, { 'Content-Type': 'text/plain' })).status, 400);
  assert.equal(game.status().rooms, 0);
});

test('a room that cannot be written is an error and does not count', async (t) => {
  let full = true;
  const { port, logs, dataDir } = await start(t, {
    limits: { roomsPerAddress: [{ count: 1, ms: 1e9 }], rooms: 1 },
    fs: hookedFs((name, file) => { if (full && name === 'writeFile') throw failure('ENOSPC', file); }),
  });
  for (let i = 0; i < 3; i++) {
    const res = await post(port, '/api/rooms', { name: ROOM });
    assert.deepEqual([res.status, res.json], [500, { error: 'save' }]);
  }
  assert.ok(logs.length && logs.every((line) => !/[a-z0-9]{16}/.test(line.replace(dataDir, ''))), logs.join(' | '));
  full = false;
  await make(port);
  const res = await post(port, '/api/rooms', { name: ROOM });
  assert.deepEqual([res.status, res.json.error], [429, 'wait']);
  assert.ok(res.json.seconds > 0);
  assert.deepEqual((await post(port, '/api/rooms', { name: ROOM }, from('203.0.113.1'))).json, { error: 'max' });
});

// ---------------------------------------------------------------------------
// Limits, from the outside
// ---------------------------------------------------------------------------

test('requests over the limit get 429, and only the address our proxy added counts', async (t) => {
  const { port } = await start(t, { limits: { requests: { burst: 5, perSecond: 0.01 } } });
  const ask = (forwarded, url = '/healthz') => request(port, 'GET', url, { headers: { 'X-Forwarded-For': forwarded } });
  for (let i = 0; i < 5; i++) assert.equal((await ask(`10.0.0.${i}, 203.0.113.1`)).status, 200);
  const res = await ask('10.0.0.99, 203.0.113.1');
  assert.deepEqual([res.status, res.json.error], [429, 'wait']);
  assert.ok(res.json.seconds > 50);
  for (const name of SECURITY) assert.ok(res.headers[name]);
  assert.equal((await ask('203.0.113.1', '/')).status, 429, 'whatever is asked for');
  await assert.rejects(connect(port, from('10.0.0.98, 203.0.113.1')), { status: 429 });
  assert.equal((await ask('203.0.113.1, 203.0.113.2')).status, 200, 'another address notices nothing');
  await connect(port, from('203.0.113.2'));
});

test('joins: too many tries of one address wait, the others play', async (t) => {
  const { port } = await start(t, { limits: { joins: { burst: 3, perSecond: 0.01 } } });
  const id = await make(port);
  for (let i = 0; i < 3; i++) assert.equal((await refusal(port, 'player-one', 'abcdefgh12345678', from('203.0.113.1'))).code, 'room');
  const { code, seconds } = await refusal(port, 'player-one', id, from('203.0.113.1'));
  assert.equal(code, 'wait');
  assert.ok(seconds > 50);
  assert.equal((await join(port, 'player-one', id, from('203.0.113.2'))).msg.t, 'welcome');
});

test('sockets: some per address, some in all, and closed ones give their place back', async (t) => {
  const { port, game } = await start(t, { limits: { socketsPerAddress: 2, sockets: 3 } });
  const [a] = [await connect(port, from('203.0.113.1')), await connect(port, from('203.0.113.1'))];
  await assert.rejects(connect(port, from('203.0.113.1')), { status: 429 });
  const b = await connect(port, from('203.0.113.2'));
  await assert.rejects(connect(port, from('203.0.113.3')), { status: 429 });
  assert.equal(game.status().sockets, 3);
  await a.leave();
  await until(() => game.status().sockets === 2, 'given back');
  await connect(port, from('203.0.113.1'));
  assert.equal(b.ws.readyState, 1);
});

test('a socket that does not join is closed, one that plays is not', async (t) => {
  const { port } = await start(t, { limits: { joinWithinMs: 150 } });
  const id = await make(port);
  const silent = await connect(port);
  const wrong = await connect(port);
  wrong.join('player-one', id, { name: 'Ana Maria' });
  const c = await enter(port, 'player-two', id);
  await within(Promise.all([silent.closed, wrong.closed]), 2000, 'both are closed');
  assert.equal(await c.buy(), 90);
});

test('a flood of messages is dropped, then the socket is closed; others play on', async (t) => {
  const { port } = await start(t, { limits: { messages: { burst: 10, perSecond: 1 }, droppedMessages: 50 } });
  const id = await make(port);
  const loud = await enter(port, 'player-one', id);
  const quiet = await enter(port, 'player-two', id);
  for (let n = 0; n < 40; n++) loud.send({ t: 'ping', n });
  await sleep(50);
  assert.equal(loud.seen.filter((m) => m.t === 'pong').length, 9);
  assert.equal(loud.ws.readyState, 1);
  for (let n = 0; n < 40; n++) loud.send({ t: 'ping', n });
  await within(loud.closed, 2000, 'closed');
  assert.equal(await quiet.buy(), 90);
});

test('ping and pong frames count like messages', async (t) => {
  const { port } = await start(t, { limits: { messages: { burst: 10, perSecond: 1 }, droppedMessages: 50 } });
  for (const kind of ['ping', 'pong']) {
    const c = await connect(port);
    for (let n = 0; n < 80; n++) c.ws[kind]('x');
    assert.equal(await within(c.closed, 2000, kind), 'wait');
  }
});

// A player who stops reading: what the server sends piles up there.
async function deaf(port, id) {
  const c = await enter(port, 'player-one', id);
  c.ws._socket.pause();
  return c;
}

for (const [what, limits] of [['bytes', { unreadAnswers: 1e9 }], ['number of answers', { bufferedBytes: 1e9 }]]) test(`who talks but never reads is cut off by the ${what}, and can come back`, async (t) => {
  const sim = createSim();
  const { port, game } = await start(t, { sim, limits: { ...limits, checkEveryMs: 1e8, messages: { burst: 1e9, perSecond: 1 } } });
  const id = await make(port);
  const c = await deaf(port, id);
  const { view } = sim;
  sim.view = (S) => ({ ...view(S), blob: randomBytes(1e5).toString('base64') }); // too small to reach the limit in bytes: snapshots stop before
  const end = performance.now() + 30_000; // it takes some seconds until the system keeps no more
  while (game.status().sockets && performance.now() < end) {
    c.ws.pong(); // looks alive, although it hears no ping
    for (let n = 0; n < 500; n++) c.send({ t: 'ping', n: 1.2345678901234567e300 });
    await sleep(20);
  }
  assert.equal(game.status().players, 0, 'cut off');
  c.ws.terminate();
  sim.view = view;
  assert.equal((await enter(port, 'player-one', id)).msg.t, 'welcome');
});

test('who talks a lot and reads is not cut off', async (t) => {
  const { port } = await start(t, { limits: { messages: { burst: 1e9, perSecond: 1 }, unreadAnswers: 100 } });
  const c = await enter(port, 'player-one', await make(port));
  for (let i = 0; i < 20; i++) {
    for (let n = 0; n < 20; n++) c.send({ t: 'ping', n: i * 20 + n });
    await c.until((m) => m.t === 'pong' && m.n === i * 20 + 19);
  }
  assert.equal(await c.buy(), 90);
});

test('who only receives and never reads is cut off too', async (t) => {
  const sim = createSim();
  const { port, game } = await start(t, { sim, limits: { checkEveryMs: 50 } });
  const id = await make(port);
  const c = await deaf(port, id);
  await sleep(200);
  assert.equal(game.status().players, 1, 'a short silence is no reason');
  const { view } = sim;
  sim.view = (S) => ({ ...view(S), blob: randomBytes(3e6).toString('base64') });
  await until(() => game.status().sockets === 0, 'cut off');
  assert.equal(game.status().players, 0);
  c.ws.terminate();
});

test('a socket we close is gone soon, also when it does not answer', async (t) => {
  const { port, game } = await start(t, { limits: { joinWithinMs: 100, closeWithinMs: 200, joins: { burst: 1, perSecond: 0.001 }, messages: { burst: 3, perSecond: 0.001 }, droppedMessages: 5 } });
  const id = await make(port);
  const frame = (msg) => { // from a client, unmasked by a mask of zeros
    const text = Buffer.from(JSON.stringify(msg));
    return Buffer.concat([Buffer.from([0x81, 0x80 | 126, text.length >> 8, text.length & 255, 0, 0, 0, 0]), text]);
  };
  const hello = { t: 'join', v: PROTOCOL, id: 'player-one', name: NAME, color: 'mint', room: 'abcdefgh12345678' };
  for (const [why, messages] of [['join', []], ['room', [hello]], ['wait', [{ ...hello, room: id }]], ['wait', Array(12).fill({ t: 'ping', n: 1 })]]) {
    const socket = net.connect(port, '127.0.0.1');
    t.after(() => socket.destroy());
    socket.on('error', () => {});
    let heard = '';
    socket.on('data', (chunk) => { heard += chunk.toString('latin1'); }); // reads, and never answers
    socket.write(upgrade());
    await until(() => heard.includes('101 Switching'), 'open');
    const began = performance.now();
    for (const message of messages) socket.write(frame(message));
    await until(() => game.status().sockets === 0, `gone: ${why}`);
    assert.ok(performance.now() - began < 1500, why);
    assert.ok(heard.endsWith(why), `${why}: the reason comes first`);
  }
});

// ---------------------------------------------------------------------------
// Players
// ---------------------------------------------------------------------------

test('only names from the list, and a room is needed', async (t) => {
  const { port, game } = await start(t);
  const id = await make(port);
  const c = await connect(port);
  const wrong = [{ name: 'Ana' }, { name: `${NAME} ` }, { name: NAME.toLowerCase() }, { name: undefined }, { room: undefined }, { room: null }, { room: 7 }, { color: 'red' }, { id: 'x' }];
  for (const [i, more] of wrong.entries()) {
    c.join('player-one', id, more);
    await until(() => c.seen.length === i + 1, JSON.stringify(more));
    assert.deepEqual(c.seen[i], { t: 'err', code: 'bad' }, JSON.stringify(more));
  }
  assert.equal(game.status().players, 0);
  c.join('player-one', id, { name: PLAYER_NAMES.at(-1) });
  const { room, lan, v } = await c.until((m) => m.t === 'welcome');
  assert.deepEqual([room, lan, v], [{ id, name: ROOM, code: null }, null, PROTOCOL]);
  assert.equal((await refusal(port, 'player-two', 'first')).code, 'room');
  const old = await connect(port);
  old.join('player-two', id, { v: 1 });
  assert.equal((await old.until((m) => m.t === 'err')).code, 'version');
});

test('the others see a hash of a player\'s id, and it does not take the seat', async (t) => {
  const { port, game } = await start(t);
  const id = await make(port);
  const secret = 'my-secret-player-id';
  const victim = await enter(port, secret, id);
  const other = await enter(port, 'player-two', id);
  const { you } = victim.msg;
  assert.notEqual(you, secret);
  assert.ok(Object.hasOwn(other.msg.S.players, you), 'the id in the game is the hash');
  const thief = await enter(port, you, id);
  assert.notEqual(thief.msg.you, you);
  assert.equal(game.status().players, 3);
  assert.equal(await victim.buy(), 90, 'still in the seat');
  const back = await enter(port, secret, id);
  assert.equal(back.msg.you, you, 'the same phone has the same seat again');
  assert.equal(await within(victim.closed, 2000, 'the old socket is replaced'), 'replaced');
  assert.ok(![...other.seen, ...thief.seen].some((m) => JSON.stringify(m).includes(secret)));
});

test('snapshots are compressed, also for browsers that offer no window size', async (t) => {
  const { port } = await start(t);
  for (const [offer, answer] of [
    ['permessage-deflate', 'permessage-deflate; server_max_window_bits=13'],
    ['permessage-deflate; client_max_window_bits', 'permessage-deflate; server_max_window_bits=13'],
  ]) {
    const { extensions } = await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: '/ws', headers: {
        Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Extensions': offer,
      } });
      req.on('upgrade', (res, socket) => { socket.destroy(); resolve({ extensions: res.headers['sec-websocket-extensions'] }); });
      req.on('response', (res) => reject(new Error(`HTTP ${res.statusCode}`)));
      req.on('error', reject);
      req.end();
    });
    assert.equal(extensions, answer);
  }
  const big = { ...(await start(t, { sim: realSim })) };
  const c = await enter(big.port, 'player-one', await make(big.port));
  const bytes = () => c.ws._socket.bytesRead;
  await until(() => c.seen.filter((m) => m.t === 'snap').length >= 3, 'snapshots');
  const [before, count] = [bytes(), c.seen.length];
  await until(() => c.seen.length >= count + 10, 'more snapshots');
  const said = c.seen.slice(count).reduce((sum, m) => sum + JSON.stringify(m).length, 0);
  assert.ok((bytes() - before) * 2 < said, `${bytes() - before} bytes for ${said}`);
});

// ---------------------------------------------------------------------------
// Secrets
// ---------------------------------------------------------------------------

test('nothing on disk or in the log tells who plays, and the log and the owner see no id of a room', async (t) => {
  let failing = false;
  const dataDir = await tempDir();
  await writeRoom(dataDir, 'damagedroom00000', { save: 'x' });
  await fs.mkdir(path.join(dataDir, 'rooms', 'emptyfolder00000'));
  const { port, srv, logs, game } = await start(t, { dataDir, sim: realSim, fs: hookedFs((name, file) => { if (failing && name !== 'readFile' && file.includes(dataDir)) throw failure('EIO', file); }) });
  const id = await make(port);
  const playing = PLAYER_NAMES[7];
  const c = await connect(port, from('203.0.113.77'));
  c.join('my-secret-player-id', id, { name: playing });
  const { you } = await c.until((m) => m.t === 'welcome');
  c.send({ t: 'move', x: 1, z: -3, ry: 0, moving: true });
  await until(() => exists(dataDir, 'rooms', id, 'save.json'), 'the first save');
  assert.equal((await refusal(port, 'my-secret-player-id', 'damagedroom00000', from('203.0.113.77'))).code, 'room');
  const seen = [JSON.stringify([game.list(), game.status()])];
  failing = true;
  const { error } = await game.remove(refOf(id));
  assert.equal(error, 'save');
  const res = await post(port, '/api/rooms', { name: ROOM });
  assert.equal(res.status, 500);
  seen.push(res.text);
  c.ws.terminate();
  await until(() => game.status().players === 0, 'left');
  await until(() => logs.length >= 4, 'logged failures');
  await assert.rejects(srv.close());
  failing = false;
  for (const text of [...seen, ...logs]) {
    for (const secret of [id, 'damagedroom00000', 'emptyfolder00000', you, 'my-secret', playing, '203.0.113']) assert.ok(!text.includes(secret), `${secret}: ${text}`);
  }
  assert.ok(logs.some((line) => line.includes(refOf(id))), logs.join(' | '));
  const files = await allFiles(dataDir);
  assert.ok(files[path.join('rooms', id, 'save.json')]);
  for (const [file, text] of Object.entries(files)) {
    for (const secret of [you, 'my-secret', playing, '203.0.113', '127.0.0.1']) assert.ok(!`${file} ${text}`.includes(secret), `${secret} in ${file}`);
  }
});

// ---------------------------------------------------------------------------
// The owner's part
// ---------------------------------------------------------------------------

test('the admin page is asked first about every request, with the address, and gets the game and the usage', async (t) => {
  const asked = [];
  const calls = {};
  const came = [];
  const usage = { read: () => ({ cpu: 0 }), came: (...who) => came.push(who), close: () => { calls.closed = true; } };
  const { port, srv, game } = await start(t, {
    adminSha256: 'ab'.repeat(32), trafficLimitGB: 7, now: () => 1_800_000_000_000,
    createUsage: (options) => { calls.usage = options; return usage; },
    createAdmin: (options) => {
      calls.admin = options;
      return { async handle(req, res, { address }) {
        asked.push([req.url, address]);
        if (req.url !== '/admin') return false;
        res.writeHead(200, { 'Content-Security-Policy': 'own' });
        res.end(JSON.stringify(options.game.list()));
        return true;
      } };
    },
  });
  const id = await make(port);
  const c = await enter(port, 'player-one', id);
  assert.deepEqual(came.map(([, address]) => address), ['loopback'], 'who got in is counted');
  assert.match(came[0][0], /^[0-9a-f]{24}$/, 'by a hash, not by the id of the phone');
  const page = await request(port, 'GET', '/admin', { headers: from('1.1.1.1, 2001:db8::9') });
  assert.equal(page.headers['content-security-policy'], 'own');
  assert.equal(page.headers['x-content-type-options'], 'nosniff');
  const [room] = page.json;
  assert.deepEqual(room, { ref: refOf(id), name: ROOM, players: 1, place: 'spring', madeAt: 1_800_000_000_000, lastPlayedAt: 1_800_000_000_000 });
  assert.deepEqual(asked, [['/api/rooms', 'loopback'], ['/admin', '2001:db8:0:0::/64']]);
  assert.equal(calls.admin.sha256, 'ab'.repeat(32));
  assert.equal(calls.admin.usage, usage);
  assert.equal(calls.usage.game, calls.admin.game);
  assert.equal(calls.usage.trafficLimitGB, 7);
  assert.deepEqual(game.status(), { players: 1, maxPlayers: 100, rooms: 1, maxRooms: 5000, activeRooms: 1, sockets: 1, startedAt: 1_800_000_000_000 });
  assert.deepEqual(await calls.admin.game.remove(room.ref), {});
  await within(c.closed, 2000, 'thrown out');
  await srv.close();
  assert.equal(calls.closed, true);
});

test('the owner\'s list: rooms with players first, then the most recently played', async (t) => {
  const dataDir = await tempDir();
  const now = Date.now();
  for (const [id, wallet, at] of [['aaaaaaaaaaaaaaaa', 1, now - 5000], ['bbbbbbbbbbbbbbbb', 2, now - 1000], ['cccccccccccccccc', 3, now - 9000]]) await writeRoom(dataDir, id, { save: saveOf(wallet, at) });
  await writeRoom(dataDir, 'dddddddddddddddd', { madeAt: now });
  const { port, game } = await start(t, { dataDir });
  await enter(port, 'player-one', 'cccccccccccccccc');
  assert.deepEqual(game.list().map(({ ref }) => ref), ['c', 'b', 'a', 'd'].map((c) => refOf(c.repeat(16))));
  assert.deepEqual(game.list().map(({ players }) => players), [1, 0, 0, 0]);
  assert.equal(game.list().at(-1).lastPlayedAt, null);
});

test('without a password there is no admin page, but warnings still go out', async (t) => {
  const got = [];
  const receiver = http.createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    got.push([req.method, req.headers['content-type'], text]);
    res.statusCode = got.length > 1 ? 500 : 200;
    res.end();
  });
  await new Promise((resolve) => receiver.listen(0, '127.0.0.1', resolve));
  t.after(() => receiver.close());
  let alert;
  const { port, logs } = await start(t, {
    alertUrl: `http://127.0.0.1:${receiver.address().port}/secret-topic`,
    createUsage: (options) => { ({ alert } = options); return { read() {}, close() { throw new Error('no matter'); } }; },
    createAdmin: () => assert.fail('no admin page was asked for'),
  });
  assert.equal((await request(port, 'GET', '/admin')).status, 404);
  await alert('Memória quase cheia');
  assert.deepEqual(got, [['POST', 'text/plain; charset=utf-8', 'Memória quase cheia']]);
  await alert('de novo');
  receiver.close();
  receiver.closeAllConnections();
  await alert('ninguém escuta');
  assert.match(logs.join('\n'), /^aviso: /);
  assert.ok(!logs.join('\n').includes('secret-topic'));
});

// ---------------------------------------------------------------------------
// Starting and stopping
// ---------------------------------------------------------------------------

test('a folder with somebody\'s home spring is refused and stays as it was', async () => {
  const dataDir = await tempDir();
  await fs.mkdir(path.join(dataDir, 'making', 'half'), { recursive: true });
  await fs.writeFile(path.join(dataDir, 'save.json'), 'anything');
  const before = await fs.readdir(dataDir, { recursive: true });
  await assert.rejects(createPublicServer({ port: 0, dataDir, origin: ORIGIN, contact: CONTACT }), { code: 'HOME_DATA' });
  assert.deepEqual(await fs.readdir(dataDir, { recursive: true }), before);
});

test('the environment: what is needed, what is optional, and what cannot be', () => {
  const good = { DATA_DIR: '/var/lib/capybara', PUBLIC_ORIGIN: 'https://springs.example', CONTACT: 'oi@springs.example' };
  assert.deepEqual(readConfig(good).config, {
    dataDir: '/var/lib/capybara', origin: 'https://springs.example', contact: 'oi@springs.example', port: 8377, host: '127.0.0.1', maxOnline: 100,
    adminSha256: null, trafficLimitGB: 2000, alertUrl: null, openRooms: false,
  });
  const all = readConfig({ ...good, PORT: '9000', HOST: '::1', MAX_ONLINE: '50', ADMIN_SHA256: 'AB'.repeat(32), TRAFFIC_LIMIT_GB: '1.5', ALERT_URL: 'https://ntfy.example/x' }).config;
  assert.deepEqual([all.port, all.host, all.maxOnline, all.adminSha256, all.trafficLimitGB, all.alertUrl], [9000, '::1', 50, 'ab'.repeat(32), 1.5, 'https://ntfy.example/x']);
  for (const [key, values] of Object.entries({
    DATA_DIR: ['', 'data', './data'], PUBLIC_ORIGIN: ['', 'springs.example', 'http://springs.example', 'https://springs.example/', 'https://springs.example/x'],
    CONTACT: ['', 'springs.example', 'a@b', '<a@b.c>'], PORT: ['x', '-1', '70000', '80.5'], HOST: ['here'], MAX_ONLINE: ['0', '-5', 'many', '201'],
    ADMIN_SHA256: ['password', 'ab'.repeat(31)], TRAFFIC_LIMIT_GB: ['0', '-1', 'x'], ALERT_URL: ['ntfy', 'file:///x'], OPEN_ROOMS: ['yes', 'ON', '1'],
  })) {
    for (const value of values) {
      const { config, problems } = readConfig({ ...good, [key]: value });
      assert.equal(config, undefined, `${key}=${value}`);
      assert.equal(problems.length, 1);
      assert.ok(problems[0].startsWith(`${key} precisa ser`), problems[0]);
    }
  }
  assert.equal(readConfig({ ...good, OPEN_ROOMS: 'on' }).config.openRooms, true);
  assert.equal(readConfig({}).problems.length, 3, 'all at once');
});

function run(t, env) {
  const child = spawn(process.execPath, [path.join(root, 'server', 'public.js')], { env: { PORT: '0', ...env } });
  t.after(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); });
  const out = { child, text: '', exit: new Promise((resolve) => child.once('exit', (code) => resolve(code))) };
  child.stdout.on('data', (chunk) => { out.text += chunk; });
  child.stderr.on('data', (chunk) => { out.text += chunk; });
  return out;
}

test('the command: refuses in Portuguese with exit code 1; SIGTERM saves everything', async (t) => {
  const dataDir = await tempDir();
  const env = { DATA_DIR: dataDir, PUBLIC_ORIGIN: ORIGIN, CONTACT };
  const missing = run(t, {});
  assert.equal(await within(missing.exit, 5000, 'exit'), 1);
  assert.match(missing.text, /não abriu: DATA_DIR precisa/);
  const home = await tempDir();
  await fs.writeFile(path.join(home, 'save.json'), '{}');
  const refused = run(t, { ...env, DATA_DIR: home });
  assert.equal(await within(refused.exit, 5000, 'exit'), 1);
  assert.match(refused.text, /save\.json/);

  const server = run(t, env);
  const port = Number((await until(() => /porta (\d+)/.exec(server.text), 'ready'))[1]);
  const busy = run(t, { ...env, PORT: String(port) });
  assert.equal(await within(busy.exit, 5000, 'exit'), 1);
  assert.match(busy.text, /já está em uso/);
  const id = await make(port);
  const c = await enter(port, 'player-one', id);
  await until(() => exists(dataDir, 'rooms', id, 'save.json'), 'the first save');
  await sleep(300);
  const { S } = c.seen.at(-1);
  server.child.kill('SIGTERM');
  assert.equal(await within(server.exit, 5000, 'exit'), 0);
  const { time } = (await readJson(dataDir, 'rooms', id, 'save.json')).state;
  assert.ok(S.time > 0.2 && time >= S.time - 0.005 - 1e-9, `${time}, seen ${S.time}, which is rounded`);
  assert.ok(!server.text.includes(id));
});
