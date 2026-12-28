// Open rooms (docs/PUBLIC.md, last section): who gets in, who has to go, what nobody may learn, and the screens with the real server.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { PROTOCOL } from '../shared/config.js';
import * as realSim from '../shared/sim.js';
import { launch } from '../scripts/pw.mjs';
import { DAY, hookedFs, ID_RE, NAME, ROOM, start, post, request, find, connect, enter, within, until, readJson, sleep, make, refOf, allFiles } from './public-helpers.js';

const OWNER = 'the-owner-secret-id';
const listed = async (port) => (await request(port, 'GET', '/api/rooms/open')).json.rooms;
async function makeOwned(port, id = OWNER) {
  const res = await post(port, '/api/rooms', { name: ROOM, id });
  assert.equal(res.status, 201, res.text);
  return res.json.id;
}
async function visit(port, id, key, more = {}) {
  const c = await connect(port);
  c.send({ t: 'join', v: PROTOCOL, id, name: NAME, color: 'mint', open: key, ...more });
  c.msg = await c.until((m) => m.t === 'welcome' || m.t === 'err');
  return c;
}
async function setOpen(c, on) {
  const before = c.seen.length;
  c.send({ t: 'open', on });
  await until(() => c.seen.slice(before).some((m) => m.t === 'room' && m.open === on), 'told');
}
async function openRoom(t, options) {
  const all = await start(t, { openRooms: true, ...options });
  const id = await makeOwned(all.port);
  const owner = await enter(all.port, OWNER, id);
  await setOpen(owner, true);
  const [{ key }] = await listed(all.port);
  return { ...all, id, owner, key };
}

test('switched off: no list, no owner on disk, no way in or to open, the page says nothing', async (t) => {
  const { port, dataDir } = await start(t);
  assert.equal((await request(port, 'GET', '/api/rooms/open')).status, 404);
  const id = await makeOwned(port);
  assert.equal((await readJson(dataDir, 'rooms', id, 'room.json')).owner, undefined);
  const c = await enter(port, OWNER, id);
  assert.deepEqual(c.msg.room, { id, name: ROOM, code: null });
  c.send({ t: 'open', on: true });
  await c.until((m) => m.t === 'err' && m.code === 'bad');
  assert.equal((await visit(port, 'visitor-one', 'x')).msg.code, 'bad');
  assert.ok(!(await request(port, 'GET', '/')).text.includes('data-open-rooms'));
  const page = (await request(port, 'GET', '/privacidade')).text;
  assert.ok(!page.includes('Jogar com todos') && !page.includes('embaralhado') && page.includes('com pessoas conhecidas.'));
});

test('a new room is locked; only who made it opens it, and only then is it listed', async (t) => {
  const { port } = await start(t, { openRooms: true });
  const id = await makeOwned(port);
  const owner = await enter(port, OWNER, id);
  const friend = await enter(port, 'friend-one', id);
  assert.deepEqual(owner.msg.room, { id, name: ROOM, code: null, open: false, owner: true, visitor: false });
  assert.deepEqual([friend.msg.room.owner, friend.msg.room.visitor], [false, false]);
  assert.deepEqual(await listed(port), []);
  friend.send({ t: 'open', on: true });
  await friend.until((m) => m.t === 'err' && m.code === 'bad');
  assert.deepEqual(await listed(port), []);
  owner.send({ t: 'open', on: 'yes' });
  await owner.until((m) => m.t === 'err' && m.code === 'bad');
  await setOpen(owner, true);
  await friend.until((m) => m.t === 'room' && m.open);
  const [room, ...more] = await listed(port);
  assert.deepEqual([room.name, room.players, room.places, more.length], [ROOM, 2, 4, 0]);
  const page = (await request(port, 'GET', '/privacidade')).text;
  assert.ok(page.includes('desconhecidos') && !page.includes('com pessoas conhecidas.') && !page.includes('<!--'));
});

test('the list says where a room is, also after a trip', async (t) => {
  const { port } = await start(t, { openRooms: true, sim: realSim });
  const { status, json: { id } } = await post(port, '/api/rooms', { name: ROOM, id: OWNER, place: 'summer' }); assert.equal(status, 201);
  const owner = await enter(port, OWNER, id); await setOpen(owner, true);
  assert.equal((await listed(port))[0].place, 'summer');
  owner.send({ t: 'travel', to: 'spring' });
  await sleep(7900); // the countdown
  await until(async () => (await listed(port))[0]?.place === 'spring', 'in spring');
});

test('a room made without an owner can never be opened', async (t) => {
  const { port } = await start(t, { openRooms: true });
  const c = await enter(port, OWNER, await make(port));
  assert.equal(c.msg.room.owner, false);
  c.send({ t: 'open', on: true });
  await c.until((m) => m.t === 'err' && m.code === 'bad');
  assert.deepEqual(await listed(port), []);
});

test('a visitor learns nothing that opens the room again, and cannot open or lock it', async (t) => {
  const { port, id, owner, key } = await openRoom(t);
  const v = await visit(port, 'visitor-one', key);
  assert.equal(v.msg.room.visitor, true);
  v.send({ t: 'open', on: false });
  await v.until((m) => m.t === 'err' && m.code === 'bad');
  await v.buy();
  const heard = JSON.stringify(v.seen) + JSON.stringify(await listed(port));
  assert.ok(!heard.includes(id) && !heard.includes(refOf(id)) && !heard.includes(OWNER));
  for (const known of [v.msg.room.id, key]) {
    assert.ok(!ID_RE.test(known));
    assert.deepEqual(await find(port, known), []);
    const c = await connect(port);
    c.join('visitor-two', known);
    assert.equal((await c.until((m) => m.t === 'err')).code, 'room');
  }
  // The owner's hash that everybody inside sees is not the owner's id.
  const thief = await visit(port, owner.msg.you, key);
  assert.equal(thief.msg.room.owner, false);
});

test('locking: visitors go at once and stay out, members stay; the next opening has another key', async (t) => {
  const { port, id, owner, key, game } = await openRoom(t);
  const friend = await enter(port, 'friend-one', id);
  const v = await visit(port, 'visitor-one', key);
  await setOpen(owner, false);
  assert.equal((await v.until((m) => m.t === 'err')).code, 'locked');
  await within(v.closed, 3000, 'visitor closed');
  assert.equal(game.status().players, 2);
  await friend.until((m) => m.t === 'room' && !m.open);
  await friend.buy();
  assert.deepEqual(await listed(port), []);
  assert.equal((await visit(port, 'visitor-one', key)).msg.code, 'locked');
  await setOpen(owner, true);
  const [room] = await listed(port);
  assert.notEqual(room.key, key);
  assert.equal((await visit(port, 'visitor-one', key)).msg.code, 'locked');
  assert.equal((await visit(port, 'visitor-one', room.key)).msg.t, 'welcome');
});

test('who has the invitation is a member, also after having been a visitor; a member stays one with a key', async (t) => {
  const { port, id, owner, key } = await openRoom(t);
  await visit(port, 'friend-one', key);
  const invited = await enter(port, 'friend-one', id);
  assert.equal(invited.msg.room.visitor, false);
  const again = await visit(port, 'friend-one', key);
  assert.deepEqual([again.msg.room.id, again.msg.room.visitor], [id, false]);
  await setOpen(owner, false);
  await again.buy();
});

test('from the list, who made the room or knows its id is a member; a wrong id helps nobody', async (t) => {
  const { port, id, owner, key } = await openRoom(t);
  const friend = await visit(port, 'friend-one', key, { known: ['zzzzzzzzzzzzzzzz', id] });
  assert.deepEqual([friend.msg.room.id, friend.msg.room.visitor], [id, false]);
  for (const known of [['zzzzzzzzzzzzzzzz'], 'x', [null], { 0: id }]) {
    const v = await visit(port, 'visitor-one', key, { known });
    assert.equal(v.msg.room.visitor, true);
    await v.leave();
  }
  await owner.leave();
  const back = await visit(port, OWNER, key);
  assert.deepEqual([back.msg.room.id, back.msg.room.visitor, back.msg.room.owner], [id, false, true]);
  await setOpen(back, false);
  await friend.buy();
});

test('locked while a visitor is on the way in: the visitor stays out', async (t) => {
  let later = 0, slow = false, held = 0;
  const hook = async (name, file) => { if (slow && name === 'rename' && file.includes('save')) { held++; await sleep(400); } };
  const { port, owner, key, game } = await openRoom(t, { now: () => Date.now() + later, fs: hookedFs(hook) });
  await sleep(300); // the first save
  later = 2 * DAY; // the disk has to be told again that the room is played
  slow = true;
  const coming = visit(port, 'visitor-one', key);
  await until(() => held > 0, 'waiting for the disk');
  await setOpen(owner, false);
  assert.equal((await coming).msg.code, 'locked');
  assert.equal(game.status().players, 1);
});

test('a visitor whose connection broke comes back, unless the room was locked meanwhile', async (t) => {
  const { port, owner, key, game } = await openRoom(t);
  const v = await visit(port, 'visitor-one', key);
  v.ws.terminate();
  await until(() => game.status().players === 1, 'gone');
  const again = await visit(port, 'visitor-one', key);
  assert.equal(again.msg.room.visitor, true);
  again.ws.terminate();
  await until(() => game.status().players === 1, 'gone again');
  await setOpen(owner, false);
  assert.equal((await visit(port, 'visitor-one', key)).msg.code, 'locked');
});

test('who made the room gets in although the room and the server are full', async (t) => {
  const { port, id, owner, key, game } = await openRoom(t, { maxOnline: 4 });
  for (const n of [1, 2, 3]) await visit(port, `visitor-${n}`, key);
  await owner.leave();
  await until(() => game.status().players === 3, 'left');
  await visit(port, 'visitor-4', key);
  assert.equal((await enter(port, OWNER, id)).msg.room.owner, true);
  assert.equal(game.status().players, 4);
});

test('empty: not listed, no visitors, open for whoever returns in time, locked after that', async (t) => {
  let clock = 0;
  const { port, id, owner, key, game } = await openRoom(t, { mono: () => performance.now() + clock });
  await owner.leave();
  await until(() => game.status().players === 0, 'left');
  assert.deepEqual(await listed(port), []);
  assert.equal((await visit(port, 'visitor-one', key)).msg.code, 'locked');
  clock += 50_000;
  const back = await enter(port, OWNER, id);
  assert.equal(back.msg.room.open, true);
  assert.equal((await listed(port)).length, 1);
  await back.leave();
  await until(() => game.status().players === 0, 'left again');
  clock += 61_000;
  const late = await enter(port, OWNER, id);
  assert.deepEqual([late.msg.room.open, late.msg.room.owner], [false, true]);
  assert.deepEqual(await listed(port), []);
});

test('after a restart rooms are locked and still know who made them', async (t) => {
  const { srv, port, id, dataDir, key } = await openRoom(t);
  assert.ok(port);
  await srv.close();
  const next = await start(t, { dataDir, openRooms: true });
  assert.deepEqual(await listed(next.port), []);
  assert.equal((await visit(next.port, 'visitor-one', key)).msg.code, 'locked');
  const owner = await enter(next.port, OWNER, id);
  assert.deepEqual([owner.msg.room.open, owner.msg.room.owner], [false, true]);
  await next.srv.close(); // no save may rename a file while they are read
  assert.ok(!JSON.stringify(await allFiles(dataDir)).includes(OWNER));
  const files = await readJson(dataDir, 'rooms', id, 'room.json');
  assert.match(files.owner, /^[0-9a-f]{16}:[0-9a-f]{64}$/);
});

test('full: visitors are refused, who made the room gets in and the last visitor goes', async (t) => {
  const { port, id, owner, key, game } = await openRoom(t);
  const visitors = [];
  for (const n of [1, 2, 3]) visitors.push(await visit(port, `visitor-${n}`, key));
  assert.equal((await visit(port, 'visitor-4', key)).msg.code, 'full');
  await owner.leave();
  await until(() => game.status().players === 3, 'owner left');
  visitors.push(await visit(port, 'visitor-4', key));
  const back = await enter(port, OWNER, id);
  assert.equal(back.msg.room.open, true);
  assert.equal((await visitors[3].until((m) => m.t === 'err')).code, 'full');
  assert.equal(game.status().players, 4);
  await setOpen(back, false);
  assert.equal(game.status().players, 1);
});

test('removing an open room takes it off the list', async (t) => {
  const { port, id, key, game } = await openRoom(t);
  await game.remove(refOf(id));
  assert.deepEqual(await listed(port), []);
  assert.equal((await visit(port, 'visitor-one', key)).msg.code, 'locked');
});

test('malformed: an id that cannot be one, and a join with both or neither', async (t) => {
  const { port, id, key } = await openRoom(t);
  for (const bad of [7, 'short', null]) assert.equal((await post(port, '/api/rooms', { name: ROOM, id: bad })).status, 400);
  assert.equal((await post(port, '/api/rooms/open', {})).status, 405);
  for (const more of [{ room: id, open: key }, {}, { open: 5 }]) {
    const c = await connect(port);
    c.send({ t: 'join', v: PROTOCOL, id: 'visitor-one', name: NAME, color: 'mint', ...more });
    assert.equal((await c.until((m) => m.t === 'err')).code, 'bad');
  }
});

test('two phones with the real server: open, find, enter, lock', async (t) => {
  await fs.mkdir('tests/out', { recursive: true });
  const { port } = await start(t, { openRooms: true, sim: realSim, origin: 'http://127.0.0.1', host: '127.0.0.1' });
  const browser = await launch('webkit');
  t.after(() => browser.close());
  const errors = [];
  const phone = async () => {
    const context = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true, bypassCSP: true });
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${port}/`);
    return page;
  };
  const playing = (page) => page.waitForFunction(() => !document.querySelector('#game').hidden && localStorage.getItem('room'), null, { timeout: 20000 });
  const [child, visitor] = [await phone(), await phone()];
  await visitor.getByText('Nenhuma sala aberta agora.').waitFor();
  assert.equal(await child.locator('#play').innerText(), 'Jogar com amigos');
  await child.screenshot({ path: 'tests/out/open-start.png', fullPage: true });
  await child.locator('#playOpen').click();
  await playing(child);
  await child.locator('#room.open').waitFor();
  await visitor.locator('.open-room-row').waitFor({ timeout: 10000 });
  await visitor.screenshot({ path: 'tests/out/open-list.png', fullPage: true });
  await visitor.locator('.open-room-row').click();
  await playing(visitor);
  assert.equal(await visitor.evaluate(() => localStorage.getItem('myRooms')), null, 'a visit is not remembered');
  await visitor.locator('#room').click();
  assert.equal(await visitor.locator('#roomWhatsApp, .invite-link, #openToggle').count(), 0);
  await visitor.screenshot({ path: 'tests/out/open-visitor.png' });
  await child.locator('#room').click();
  assert.equal(await child.locator('#roomWhatsApp').count(), 1);
  await child.screenshot({ path: 'tests/out/open-owner.png' });
  await child.locator('#openToggle').click();
  await visitor.waitForFunction(() => !document.querySelector('#start').hidden && document.querySelector('#roomMessage').textContent.includes('trancada'));
  await child.getByText('Sala trancada', { exact: true }).waitFor();
  await child.screenshot({ path: 'tests/out/open-locked.png' });
  await sleep(1500);
  assert.ok(await visitor.locator('#start').isVisible(), 'the visitor does not come back by itself');
  await child.locator('#openToggle').click();
  await child.locator('#room.open').waitFor();
  await visitor.goto(`http://127.0.0.1:${port}/privacidade`);
  await visitor.screenshot({ path: 'tests/out/open-privacy.png', fullPage: true });
  assert.deepEqual(errors, []);
});

test('an invited friend who enters from the list stays when the room is locked, also after a broken connection', async (t) => {
  const { port, id, owner, key } = await openRoom(t, { sim: realSim, origin: 'http://127.0.0.1' });
  await setOpen(owner, false); // the friend's page opens while the room is locked, so it cannot know the next key
  const browser = await launch('webkit');
  t.after(() => browser.close());
  const page = await (await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true, bypassCSP: true })).newPage();
  await page.addInitScript(() => { const Real = window.WebSocket; window.WebSocket = class extends Real { constructor(...a) { super(...a); window.lastSocket = this; } }; });
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.evaluate((room) => localStorage.setItem('myRooms', JSON.stringify([room])), { id, name: ROOM });
  await page.reload();
  await page.getByText('Nenhuma sala aberta agora.').waitFor();
  await setOpen(owner, true);
  assert.notEqual((await listed(port))[0].key, key);
  await page.locator('.open-room-row').click({ timeout: 10000 });
  await page.waitForFunction((want) => JSON.parse(localStorage.getItem('room') || 'null')?.id === want, id);
  await setOpen(owner, false);
  await page.evaluate(() => window.lastSocket.close());
  await sleep(1500);
  assert.deepEqual(await page.evaluate(() => [document.querySelector('#game').hidden, document.querySelector('#start').hidden]), [false, true], await page.locator('#roomMessage').textContent());
  assert.equal((await find(port, id))[0].players, 2);
});

test('small phones: both buttons and the warning are seen without scrolling', async (t) => {
  await fs.mkdir('tests/out', { recursive: true });
  const { port, id } = await openRoom(t, { sim: realSim, origin: 'http://127.0.0.1' });
  const browser = await launch('webkit');
  t.after(() => browser.close());
  for (const [width, height] of [[320, 480], [320, 568], [320, 640], [375, 553], [375, 667], [390, 740]]) {
    const page = await (await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, bypassCSP: true })).newPage();
    const seen = async (...ids) => {
      const bottom = await page.locator('#join').evaluate((card) => Math.min(innerHeight, card.getBoundingClientRect().bottom));
      for (const id of ids) {
        const box = await page.locator(id).boundingBox();
        assert.ok(box && box.y >= 0 && box.y + box.height <= bottom, `${id} at ${width}x${height}: ${JSON.stringify(box)}, ${bottom}`);
      }
    };
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.locator('.open-room-row').waitFor();
    await page.screenshot({ path: `tests/out/open-${width}x${height}.png` });
    await seen('.open-room-row', '#play', '#playOpen', '#playOpenHint');
    await page.evaluate(() => { document.querySelector('#roomMessage').textContent = 'Essa sala foi trancada ou ficou vazia. Escolha outra ou comece a sua.'; });
    if (height >= 640) await seen('#play', '#playOpen', '#playOpenHint');
    await page.evaluate((room) => localStorage.setItem('myRooms', JSON.stringify([room])), { id, name: ROOM });
    await page.reload();
    await page.locator('.open-room-row').waitFor();
    await seen('.open-room-row', '#play');
  }
});
