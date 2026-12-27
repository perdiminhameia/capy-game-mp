import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './ui-helpers.js';

async function withClient(fn) {
  const client = await setup();
  try { await fn(client); assert.deepEqual(client.errors, []); }
  finally { await client.close(); }
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, what = 'condition', limit = 8000) {
  const end = Date.now() + limit;
  while (!(await check())) {
    if (Date.now() > end) assert.fail(`never happened: ${what}`);
    await wait(25);
  }
}
const text = (c, id) => c.page.locator(id).textContent();
const row = (c, name) => c.page.locator('#roomList .room-row', { hasText: name });

test('room list shows name, count, lock, last room and full rows are not tappable', () => withClient(async c => {
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 3, 'rooms load');
  assert.match(await row(c, 'First spring').textContent(), /0 of 4/);
  assert.equal(await row(c, 'Leo spring').locator('.room-lock').count(), 1, 'locked shows a lock');
  assert.equal(await row(c, 'First spring').locator('.room-lock').count(), 0);
  c.setRooms([
    { id: 'first', name: 'First spring', locked: false, players: 0, places: 4, first: true },
    { id: 'full1', name: 'Crowded spring', locked: false, players: 4, places: 4 },
    { id: 'last1', name: 'My spring', locked: false, players: 1, places: 4 },
  ]);
  await c.page.reload();
  await until(async () => (await c.page.locator('#roomList .room-row').count()) === 3, 'rooms after reload');
  assert.match(await row(c, 'Crowded spring').textContent(), /Full/);
  assert.equal(await row(c, 'Crowded spring').isDisabled(), true);
  await c.page.evaluate(() => localStorage.setItem('room', JSON.stringify({ id: 'last1', code: null })));
  await c.page.reload();
  await until(async () => (await row(c, 'My spring').textContent()).includes('Last room'), 'last room marked');
}));

test('entering without a name focuses the name field and says so', () => withClient(async c => {
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 1, 'rooms load');
  await row(c, 'First spring').click();
  assert.match(await text(c, '#roomMessage'), /name/i);
  assert.equal(await c.page.evaluate(() => document.activeElement.id), 'name');
  assert.equal(c.messages.filter(m => m.t === 'join').length, 0);
}));

test('a locked room asks for the code, a wrong code can be retried, then it joins', () => withClient(async c => {
  await c.page.locator('#name').fill('Ana');
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 2, 'rooms load');
  await row(c, 'Leo spring').click();
  await until(() => c.page.locator('#codePrompt').isVisible(), 'code prompt');
  assert.equal(await c.page.locator('#roomCode').getAttribute('inputmode'), 'numeric');
  await c.page.locator('#roomCode').fill('0000');
  await c.page.locator('#codeEnter').click();
  await until(async () => (await text(c, '#codeMessage')).includes("didn't work"), 'wrong code message');
  await until(() => c.page.locator('#start').isVisible(), 'back on the start screen');
  await c.page.locator('#roomCode').fill('1234');
  await c.page.locator('#codeEnter').click();
  await until(() => c.page.evaluate(() => !document.querySelector('#game').hidden), 'joined after retry');
  const join = c.messages.filter(m => m.t === 'join').at(-1);
  assert.equal(join.room, 'ab12cd34');
  assert.equal(join.code, '1234');
}));

test('a remembered code enters a locked room in one tap', () => withClient(async c => {
  await c.page.evaluate(() => localStorage.setItem('room', JSON.stringify({ id: 'ab12cd34', code: '1234' })));
  await c.page.reload();
  await c.page.locator('#name').fill('Ana');
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 2, 'rooms load');
  await row(c, 'Leo spring').click();
  await until(() => c.page.evaluate(() => !document.querySelector('#game').hidden), 'joined');
  assert.equal(await c.page.locator('#codePrompt').isHidden(), true);
  const join = c.messages.filter(m => m.t === 'join').at(-1);
  assert.equal(join.room, 'ab12cd34');
  assert.equal(join.code, '1234');
}));

test('a wait error says how long to wait and does not retry on its own', () => withClient(async c => {
  await c.page.locator('#name').fill('Ana');
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 2, 'rooms load');
  c.joinError = { code: 'wait', seconds: 42 };
  await row(c, 'Leo spring').click();
  await until(() => c.page.locator('#codePrompt').isVisible(), 'code prompt');
  await c.page.locator('#roomCode').fill('1234');
  await c.page.locator('#codeEnter').click();
  await until(async () => (await text(c, '#codeMessage')).includes('42'), 'wait message');
  await wait(600);
  assert.equal(c.messages.filter(m => m.t === 'join').length, 1, 'no retry loop');
  c.joinError = null;
}));

test('a full error brings the player back to the list', () => withClient(async c => {
  await c.page.locator('#name').fill('Ana');
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 1, 'rooms load');
  c.joinError = { code: 'full' };
  await c.page.locator('#join button[type=submit]').click();
  await until(async () => (await text(c, '#roomMessage')).match(/full/i), 'full message');
  assert.equal(await c.page.locator('#start').isVisible(), true);
  assert.equal(await c.page.locator('#game').isHidden(), true);
  await wait(600);
  assert.equal(c.messages.filter(m => m.t === 'join').length, 1);
  c.joinError = null;
}));

test('an invitation link enters its room and cleans the address bar', () => withClient(async c => {
  const origin = await c.page.evaluate(() => location.origin);
  await c.page.goto(`${origin}/?room=ab12cd34&code=1234`);
  await c.page.locator('#name').fill('Ana');
  await until(async () => (await text(c, '#inviteText')).includes("You're invited to Leo spring"), 'invitation shown');
  assert.equal(await c.page.evaluate(() => location.search), '');
  await c.page.locator('#inviteEnter').click();
  await until(() => c.page.evaluate(() => !document.querySelector('#game').hidden), 'joined by invitation');
  await until(() => c.messages.some(m => m.t === 'join' && m.room === 'ab12cd34'), 'join by invitation');
  const join = c.messages.filter(m => m.t === 'join').at(-1);
  assert.equal(join.room, 'ab12cd34');
  assert.equal(join.code, '1234');
}));

test('an invitation to a room that is gone says so and shows the list', () => withClient(async c => {
  const origin = await c.page.evaluate(() => location.origin);
  await c.page.goto(`${origin}/?room=gone12345`);
  await until(async () => (await text(c, '#inviteText')).match(/gone/i), 'gone message');
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 1, 'list still shown');
}));

test('making an open room suggests a name and goes in', () => withClient(async c => {
  await c.page.locator('#name').fill('Ana');
  await c.page.locator('#newRoom').click();
  await until(() => c.page.locator('#newRoomPanel').isVisible(), 'new room panel');
  assert.equal(await c.page.locator('#newRoomName').inputValue(), "Ana's spring");
  await c.page.locator('#createRoom').click();
  await until(() => c.page.evaluate(() => !document.querySelector('#game').hidden), 'joined new room');
  const post = c.httpLog.find(r => r.url === '/api/rooms' && r.method === 'POST');
  assert.deepEqual(JSON.parse(post.body), { name: "Ana's spring", code: null });
  await until(() => c.messages.some(m => m.t === 'join' && m.room === c.rooms.at(-1).id), 'join of the new room');
  const join = c.messages.filter(m => m.t === 'join').at(-1);
  assert.equal(join.code, undefined);
}));

test('making a locked room sends the code and joins with it', () => withClient(async c => {
  await c.page.locator('#name').fill('Ana');
  await c.page.locator('#newRoom').click();
  await c.page.locator('#newRoomLocked').click();
  await until(() => c.page.locator('#newRoomCodeWrap').isVisible(), 'code field');
  await c.page.locator('#newRoomCode').fill('9876');
  await c.page.locator('#createRoom').click();
  await until(() => c.page.evaluate(() => !document.querySelector('#game').hidden), 'joined locked room');
  await until(() => c.messages.some(m => m.t === 'join' && m.code === '9876'), 'join with the code');
  const join = c.messages.filter(m => m.t === 'join').at(-1);
  assert.equal(join.code, '9876');
}));

test('with max rooms, making one explains deleting an empty room first', () => withClient(async c => {
  c.setRooms(Array.from({ length: 5 }, (_, i) => ({ id: `room${i}`, name: `Spring ${i}`, locked: false, players: 0, places: 4, first: i === 0 })));
  await c.page.reload();
  await c.page.locator('#name').fill('Ana');
  await until(async () => (await c.page.locator('#roomList .room-row').count()) === 5, 'five rooms');
  await c.page.locator('#newRoom').click();
  await c.page.locator('#createRoom').click();
  await until(async () => (await text(c, '#newRoomMessage')).match(/Delete an empty room/i), 'max message');
  assert.equal(c.messages.filter(m => m.t === 'join').length, 0);
}));

test('deleting asks for confirmation naming the room and its progress', () => withClient(async c => {
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 3, 'rooms load');
  await c.page.locator('[aria-label="Delete Empty spring"]').click();
  await until(() => c.page.locator('#deleteConfirm').isVisible(), 'confirmation');
  const message = await text(c, '#deleteText');
  assert.match(message, /Empty spring/);
  assert.match(message, /progress will be gone/);
  await c.page.locator('#deleteCancel').click();
  assert.equal(c.httpLog.filter(r => r.url.includes('/delete')).length, 0, 'cancel deletes nothing');
  await c.page.locator('[aria-label="Delete Empty spring"]').click();
  await c.page.locator('#deleteConfirmBtn').click();
  await until(async () => !(await c.page.locator('#roomList').textContent()).includes('Empty spring'), 'room gone from list');
  assert.equal(c.rooms.some(r => r.id === 'empty1'), false);
}));

test('deleting a locked room needs its code', () => withClient(async c => {
  c.setRooms([
    { id: 'first', name: 'First spring', locked: false, players: 0, places: 4, first: true },
    { id: 'lock1', name: 'Secret spring', locked: true, players: 0, places: 4 },
  ]);
  c.roomCodes.lock1 = '9999';
  await c.page.reload();
  await until(async () => (await c.page.locator('#roomList .room-row').count()) === 2, 'rooms load');
  await c.page.locator('[aria-label="Delete Secret spring"]').click();
  await c.page.locator('#deleteCode').fill('1111');
  await c.page.locator('#deleteConfirmBtn').click();
  await until(async () => (await text(c, '#deleteMessage')).match(/didn't work/i), 'wrong code message');
  assert.equal(c.rooms.some(r => r.id === 'lock1'), true);
  await c.page.locator('#deleteCode').fill('9999');
  await c.page.locator('#deleteConfirmBtn').click();
  await until(async () => !(await c.page.locator('#roomList').textContent()).includes('Secret spring'), 'deleted with code');
}));

test('the room sheet invites by WhatsApp, shows a copyable link, and leaving reloads', () => withClient(async c => {
  await c.join();
  await c.page.locator('#room').click();
  await until(() => c.page.locator('#roomSheet').isVisible(), 'room sheet');
  assert.match(await c.page.locator('#roomSheetBody').textContent(), /First spring/);
  const href = await c.page.locator('#roomWhatsApp').getAttribute('href');
  assert.match(href, /^https:\/\/wa\.me\/\?text=/);
  const decoded = decodeURIComponent(href.split('text=')[1]);
  assert.match(decoded, /192\.168\.1\.20:8377\/\?room=first/, 'lan base on localhost');
  assert.equal(await c.page.locator('#roomWhatsApp').getAttribute('target'), '_blank');
  assert.equal(await c.page.locator('#roomWhatsApp').getAttribute('rel'), 'noopener');
  const link = await c.page.locator('.invite-link').inputValue();
  assert.match(link, /\/\?room=first$/);
  await c.page.locator('#roomSheetBody').getByRole('button', { name: 'Leave room' }).click();
  await until(() => c.page.locator('#start').isVisible(), 'back at the start screen');
}));

test('a hostile room name is shown as text, not markup', () => withClient(async c => {
  c.setRooms([
    { id: 'first', name: 'First spring', locked: false, players: 0, places: 4, first: true },
    { id: 'evil1', name: '<img src=x onerror=alert(1)>', locked: false, players: 0, places: 4 },
  ]);
  await c.page.reload();
  await until(async () => (await c.page.locator('#roomList').textContent()).includes('<img src=x onerror=alert(1)>'), 'hostile name shown');
  assert.equal(await c.page.locator('#roomList img').count(), 0);
}));

test('the list refreshes while the start screen is shown', () => withClient(async c => {
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 1, 'initial list');
  c.setRooms([
    { id: 'first', name: 'First spring', locked: false, players: 0, places: 4, first: true },
    { id: 'fresh1', name: 'Fresh spring', locked: false, players: 0, places: 4 },
  ]);
  await until(async () => (await c.page.locator('#roomList').textContent()).includes('Fresh spring'), 'refreshed list', 9000);
}));

test('celebration is remembered per room, the first room keeps the old key', () => withClient(async c => {
  await c.join();
  c.socket.send(JSON.stringify({ t: 'welcome', v: 3, you: c.messages.find(m => m.t === 'join').id, S: c.state, away: 0, room: { id: 'other1', name: 'Other spring', code: null }, lan: null }));
  await wait(150);
  c.snap([{ e: 'done' }]);
  await until(() => c.page.locator('#celebration').isVisible(), 'celebration in other room');
  assert.equal(await c.page.evaluate(() => localStorage.getItem('celebrated:other1')), '1');
  assert.equal(await c.page.evaluate(() => localStorage.getItem('celebrated')), null);
}));
