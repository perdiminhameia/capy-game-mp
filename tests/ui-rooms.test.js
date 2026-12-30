import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './ui-helpers.js';
import { PROTOCOL } from '../shared/config.js';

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
  assert.match(await row(c, 'Spring Principal').textContent(), /0 de 4/);
  assert.equal(await row(c, 'Spring do Leo').locator('.room-lock').count(), 1, 'locked shows a lock');
  assert.equal(await row(c, 'Spring Principal').locator('.room-lock').count(), 0);
  c.setRooms([
    { id: 'first', name: 'Spring Principal', locked: false, players: 0, places: 4, first: true },
    { id: 'full1', name: 'Spring lotada', locked: false, players: 4, places: 4 },
    { id: 'last1', name: 'My spring', locked: false, players: 1, places: 4 },
  ]);
  await c.page.reload();
  await until(async () => (await c.page.locator('#roomList .room-row').count()) === 3, 'rooms after reload');
  assert.match(await row(c, 'Spring lotada').textContent(), /Cheia/);
  assert.equal(await row(c, 'Spring lotada').isDisabled(), true);
  await c.page.evaluate(() => localStorage.setItem('room', JSON.stringify({ id: 'last1', code: null })));
  await c.page.reload();
  await until(async () => (await row(c, 'My spring').textContent()).includes('Última sala'), 'last room marked');
}));

test('entering without a name focuses the name field and says so', () => withClient(async c => {
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 1, 'rooms load');
  await row(c, 'Spring Principal').click();
  assert.match(await text(c, '#roomMessage'), /nome/i);
  assert.equal(await c.page.evaluate(() => document.activeElement.id), 'name');
  assert.equal(c.messages.filter(m => m.t === 'join').length, 0);
}));

test('a locked room asks for the code, a wrong code can be retried, then it joins', () => withClient(async c => {
  await c.page.locator('#name').fill('Ana');
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 2, 'rooms load');
  await row(c, 'Spring do Leo').click();
  await until(() => c.page.locator('#codePrompt').isVisible(), 'code prompt');
  assert.equal(await c.page.locator('#roomCode').getAttribute('inputmode'), 'numeric');
  await c.page.locator('#roomCode').fill('0000');
  await c.page.locator('#codeEnter').click();
  await until(async () => (await text(c, '#codeMessage')).includes('Código errado'), 'wrong code message');
  await until(() => c.page.locator('#start').isVisible(), 'back on the start screen');
  await c.page.locator('#roomCode').fill('1234');
  await c.page.locator('#codeEnter').click();
  await until(() => c.messages.filter(m => m.t === 'join').length === 2, 'joined after retry');
  const join = c.messages.filter(m => m.t === 'join').at(-1);
  assert.equal(join.room, 'ab12cd34');
  assert.equal(join.code, '1234');
}));

test('a remembered code enters a locked room in one tap', () => withClient(async c => {
  await c.page.evaluate(() => localStorage.setItem('room', JSON.stringify({ id: 'ab12cd34', code: '1234' })));
  await c.page.reload();
  await c.page.locator('#name').fill('Ana');
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 2, 'rooms load');
  await row(c, 'Spring do Leo').click();
  await until(() => c.page.evaluate(() => !document.querySelector('#game').hidden), 'joined');
  await until(() => c.messages.some(m => m.t === 'join'), 'the join arrives');
  assert.equal(await c.page.locator('#codePrompt').isHidden(), true);
  const join = c.messages.filter(m => m.t === 'join').at(-1);
  assert.equal(join.room, 'ab12cd34');
  assert.equal(join.code, '1234');
}));

test('a wait error says how long to wait and does not retry on its own', () => withClient(async c => {
  await c.page.locator('#name').fill('Ana');
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 2, 'rooms load');
  c.joinError = { code: 'wait', seconds: 42 };
  await row(c, 'Spring do Leo').click();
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
  await until(async () => (await text(c, '#roomMessage')).match(/cheia/i), 'full message');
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
  await until(async () => (await text(c, '#inviteText')).includes("Você recebeu um convite para Spring do Leo"), 'invitation shown');
  assert.equal(await c.page.evaluate(() => location.search), '');
  assert.equal(await text(c, '#play'), 'Jogar em Spring do Leo');
  await c.page.locator('#play').click();
  await until(() => c.page.evaluate(() => !document.querySelector('#game').hidden), 'joined by invitation');
  await until(() => c.messages.some(m => m.t === 'join' && m.room === 'ab12cd34'), 'join by invitation');
  const join = c.messages.filter(m => m.t === 'join').at(-1);
  assert.equal(join.room, 'ab12cd34');
  assert.equal(join.code, '1234');
}));

test('an invitation to a room that is gone says so and shows the list', () => withClient(async c => {
  const origin = await c.page.evaluate(() => location.origin);
  await c.page.goto(`${origin}/?room=gone12345`);
  await until(async () => (await text(c, '#inviteText')).match(/não existe mais/i), 'gone message');
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 1, 'list still shown');
}));

test('making an open room suggests a name and goes in', () => withClient(async c => {
  await c.page.locator('#name').fill('Ana');
  await c.page.locator('#newRoom').click();
  await until(() => c.page.locator('#newRoomPanel').isVisible(), 'new room panel');
  assert.equal(await c.page.locator('#newRoomName').inputValue(), 'Spring de Ana');
  await c.page.locator('#createRoom').click();
  await until(() => c.page.evaluate(() => !document.querySelector('#game').hidden), 'joined new room');
  const post = c.httpLog.find(r => r.url === '/api/rooms' && r.method === 'POST');
  assert.deepEqual(JSON.parse(post.body), { name: 'Spring de Ana', code: null });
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
  await until(async () => (await text(c, '#newRoomMessage')).match(/Apague uma sala vazia/i), 'max message');
  assert.equal(c.messages.filter(m => m.t === 'join').length, 0);
}));

test('deleting asks for confirmation naming the room and its progress', () => withClient(async c => {
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 3, 'rooms load');
  await c.page.locator('[aria-label="Apagar Spring vazia"]').click();
  await until(() => c.page.locator('#deleteConfirm').isVisible(), 'confirmation');
  const message = await text(c, '#deleteText');
  assert.match(message, /Spring vazia/);
  assert.match(message, /progresso dela vai sumir/);
  await c.page.locator('#deleteCancel').click();
  assert.equal(c.httpLog.filter(r => r.url.includes('/delete')).length, 0, 'cancel deletes nothing');
  await c.page.locator('[aria-label="Apagar Spring vazia"]').click();
  await c.page.locator('#deleteConfirmBtn').click();
  await until(async () => !(await c.page.locator('#roomList').textContent()).includes('Spring vazia'), 'room gone from list');
  assert.equal(c.rooms.some(r => r.id === 'empty1'), false);
}));

test('deleting a locked room needs its code', () => withClient(async c => {
  c.setRooms([
    { id: 'first', name: 'Spring Principal', locked: false, players: 0, places: 4, first: true },
    { id: 'lock1', name: 'Secret spring', locked: true, players: 0, places: 4 },
  ]);
  c.roomCodes.lock1 = '9999';
  await c.page.reload();
  await until(async () => (await c.page.locator('#roomList .room-row').count()) === 2, 'rooms load');
  await c.page.locator('[aria-label="Apagar Secret spring"]').click();
  await c.page.locator('#deleteCode').fill('1111');
  await c.page.locator('#deleteConfirmBtn').click();
  await until(async () => (await text(c, '#deleteMessage')).match(/Código errado/i), 'wrong code message');
  assert.equal(c.rooms.some(r => r.id === 'lock1'), true);
  await c.page.locator('#deleteCode').fill('9999');
  await c.page.locator('#deleteConfirmBtn').click();
  await until(async () => !(await c.page.locator('#roomList').textContent()).includes('Secret spring'), 'deleted with code');
}));

test('the room sheet invites by WhatsApp, shows a copyable link, and leaving reloads', () => withClient(async c => {
  await c.join();
  await c.page.locator('#room').click();
  await until(() => c.page.locator('#roomSheet').isVisible(), 'room sheet');
  assert.equal(await text(c, '#roomSheetTitle'), 'Spring Principal');
  assert.equal(await c.page.locator('#roomSheetBody').locator('h3').count(), 0, 'name only in the title');
  const href = await c.page.locator('#roomWhatsApp').getAttribute('href');
  assert.match(href, /^https:\/\/wa\.me\/\?text=/);
  const decoded = decodeURIComponent(href.split('text=')[1]);
  assert.match(decoded, /192\.168\.1\.20:8377\/\?room=first/, 'lan base on localhost');
  assert.equal(await c.page.locator('#roomWhatsApp').getAttribute('target'), '_blank');
  assert.equal(await c.page.locator('#roomWhatsApp').getAttribute('rel'), 'noopener');
  const link = await c.page.locator('.invite-link').inputValue();
  assert.match(link, /\/\?room=first$/);
  await c.page.locator('#roomSheetBody').getByRole('button', { name: 'Sair da sala' }).click();
  await until(() => c.page.locator('#start').isVisible(), 'back at the start screen');
}));

test('a hostile room name is shown as text, not markup', () => withClient(async c => {
  c.setRooms([
    { id: 'first', name: 'Spring Principal', locked: false, players: 0, places: 4, first: true },
    { id: 'evil1', name: '<img src=x onerror=alert(1)>', locked: false, players: 0, places: 4 },
  ]);
  await c.page.reload();
  await until(async () => (await c.page.locator('#roomList').textContent()).includes('<img src=x onerror=alert(1)>'), 'hostile name shown');
  assert.equal(await c.page.locator('#roomList img').count(), 0);
}));

test('the list refreshes while the start screen is shown', () => withClient(async c => {
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 1, 'initial list');
  c.setRooms([
    { id: 'first', name: 'Spring Principal', locked: false, players: 0, places: 4, first: true },
    { id: 'fresh1', name: 'Fresh spring', locked: false, players: 0, places: 4 },
  ]);
  await until(async () => (await c.page.locator('#roomList').textContent()).includes('Fresh spring'), 'refreshed list', 9000);
}));

test('celebration is remembered per room, the first room keeps the old key', () => withClient(async c => {
  await c.join();
  c.socket.send(JSON.stringify({ t: 'welcome', v: PROTOCOL, you: c.messages.find(m => m.t === 'join').id, S: c.state, away: 0, room: { id: 'other1', name: 'Other spring', code: null }, lan: null }));
  await wait(150);
  c.snap([{ e: 'done' }]);
  await until(() => c.page.locator('#celebration').isVisible(), 'celebration in other room');
  assert.equal(await c.page.evaluate(() => localStorage.getItem('celebrated:other1')), '1');
  assert.equal(await c.page.evaluate(() => localStorage.getItem('celebrated')), null);
}));

test('world and hud are built once: wrong code, right code, one emote sends one message', () => withClient(async c => {
  await c.page.locator('#name').fill('Ana');
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 2, 'rooms load');
  await row(c, 'Spring do Leo').click();
  await until(() => c.page.locator('#codePrompt').isVisible(), 'code prompt');
  await c.page.locator('#roomCode').fill('0000');
  await c.page.locator('#codeEnter').click();
  await until(async () => (await text(c, '#codeMessage')).includes('Código errado'), 'wrong code');
  await c.page.locator('#roomCode').fill('1234');
  await c.page.locator('#codeEnter').click();
  await until(() => c.page.evaluate(() => !document.querySelector('#game').hidden), 'joined');
  await wait(150);
  assert.equal(await c.page.locator('#emotes button').count(), 3, 'emote buttons built once');
  assert.equal(await c.page.locator('.upgrade').count(), 6, 'upgrade rows built once');
  await c.page.locator('#emote').click();
  await c.page.locator('#emotes [aria-label=Coração]').click();
  await until(() => c.messages.some(m => m.t === 'emote'));
  await wait(200);
  assert.equal(c.messages.filter(m => m.t === 'emote').length, 1);
}));

test('Enter in the code field submits the code, not the form', () => withClient(async c => {
  await c.page.locator('#name').fill('Ana');
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 2, 'rooms load');
  await row(c, 'Spring do Leo').click();
  await until(() => c.page.locator('#codePrompt').isVisible(), 'code prompt');
  assert.equal(await c.page.locator('#play').isHidden(), true, 'panel replaces the main button');
  assert.equal(await c.page.locator('#roomList').isHidden(), true, 'panel replaces the list');
  await c.page.locator('#roomCode').fill('1234');
  await c.page.locator('#roomCode').press('Enter');
  await until(() => c.messages.some(m => m.t === 'join' && m.room === 'ab12cd34' && m.code === '1234'), 'joined by Enter');
}));

test('Enter in the new room fields makes the room, not the default one', () => withClient(async c => {
  await c.page.locator('#name').fill('Ana');
  await c.page.locator('#newRoom').click();
  await until(() => c.page.locator('#newRoomPanel').isVisible(), 'new room panel');
  await c.page.locator('#newRoomName').fill('Enter spring');
  await c.page.locator('#newRoomName').press('Enter');
  await until(() => c.messages.some(m => m.t === 'join' && m.room), 'joined new room');
  const post = c.httpLog.find(r => r.url === '/api/rooms' && r.method === 'POST');
  assert.equal(JSON.parse(post.body).name, 'Enter spring');
}));

test('Enter in the new room code field makes a locked room', () => withClient(async c => {
  await c.page.locator('#name').fill('Ana');
  await c.page.locator('#newRoom').click();
  await c.page.locator('#newRoomLocked').click();
  await c.page.locator('#newRoomCode').fill('2468');
  await c.page.locator('#newRoomCode').press('Enter');
  await until(() => c.messages.some(m => m.t === 'join' && m.code === '2468'), 'joined locked room by Enter');
}));

test('Enter in the delete code field deletes the room', () => withClient(async c => {
  c.setRooms([
    { id: 'first', name: 'Spring Principal', locked: false, players: 0, places: 4, first: true },
    { id: 'lock1', name: 'Secret spring', locked: true, players: 0, places: 4 },
  ]);
  c.roomCodes.lock1 = '9999';
  await c.page.reload();
  await until(async () => (await c.page.locator('#roomList .room-row').count()) === 2, 'rooms load');
  await c.page.locator('[aria-label="Apagar Secret spring"]').click();
  await until(() => c.page.locator('#deleteConfirm').isVisible(), 'confirmation');
  await c.page.locator('#deleteCode').fill('9999');
  await c.page.locator('#deleteCode').press('Enter');
  await until(async () => !(await c.page.locator('#roomList').textContent()).includes('Secret spring'), 'deleted by Enter');
}));

test('Enter in the name field enters the invited room, not the first one', () => withClient(async c => {
  const origin = await c.page.evaluate(() => location.origin);
  await c.page.goto(`${origin}/?room=ab12cd34&code=1234`);
  await until(async () => (await text(c, '#play')).includes('Spring do Leo'), 'play names the invited room');
  await c.page.locator('#name').fill('Ana');
  await c.page.locator('#name').press('Enter');
  await until(() => c.messages.some(m => m.t === 'join' && m.room === 'ab12cd34' && m.code === '1234'), 'joined invited room by Enter');
}));

test('Play names the last room, and never enters another one when it is full or gone', () => withClient(async c => {
  await c.page.evaluate(() => localStorage.setItem('room', JSON.stringify({ id: 'last1', code: null })));
  c.setRooms([
    { id: 'first', name: 'Spring Principal', locked: false, players: 0, places: 4, first: true },
    { id: 'last1', name: 'Last spring', locked: false, players: 0, places: 4 },
  ]);
  await c.page.reload();
  await c.page.locator('#name').fill('Ana');
  await until(async () => (await text(c, '#play')) === 'Jogar em Last spring', 'play names last room');
  c.setRooms([
    { id: 'first', name: 'Spring Principal', locked: false, players: 0, places: 4, first: true },
    { id: 'last1', name: 'Last spring', locked: false, players: 4, places: 4 },
  ]);
  await c.page.reload();
  await c.page.locator('#name').fill('Ana');
  await until(async () => (await text(c, '#play')) === 'Last spring está cheia', 'full last room named');
  assert.equal(await c.page.locator('#play').isDisabled(), true);
  await c.page.locator('#name').press('Enter');
  await wait(400);
  assert.equal(c.messages.filter(m => m.t === 'join').length, 0, 'no silent entry elsewhere');
  c.setRooms([{ id: 'first', name: 'Spring Principal', locked: false, players: 0, places: 4, first: true }]);
  await c.page.reload();
  await c.page.locator('#name').fill('Ana');
  await until(async () => (await text(c, '#play')) === 'Jogar em Spring Principal', 'gone last room falls back to the named first room');
  await c.page.locator('#play').click();
  await until(() => c.messages.some(m => m.t === 'join' && m.room === 'first'), 'joined the named room');
}));

test('a stored name does not satisfy the name field', () => withClient(async c => {
  await c.page.evaluate(() => localStorage.setItem('name', 'Stored'));
  await c.page.reload();
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 1, 'rooms load');
  assert.equal(await c.page.locator('#name').inputValue(), 'Stored', 'field is prefilled, then cleared');
  await c.page.locator('#name').fill('');
  await row(c, 'Spring Principal').click();
  assert.match(await text(c, '#roomMessage'), /nome/i);
  assert.equal(c.messages.filter(m => m.t === 'join').length, 0);
}));

test('an invitation code that is not 4 digits is treated as missing', () => withClient(async c => {
  const origin = await c.page.evaluate(() => location.origin);
  await c.page.goto(`${origin}/?room=ab12cd34&code=12`);
  await c.page.locator('#name').fill('Ana');
  await until(async () => (await text(c, '#play')).includes('Spring do Leo'), 'play names invited room');
  await c.page.locator('#play').click();
  await until(() => c.page.locator('#codePrompt').isVisible(), 'asks for the code instead of sending a bad one');
  await c.page.locator('#roomCode').fill('1234');
  await c.page.locator('#codeEnter').click();
  await until(() => c.messages.some(m => m.t === 'join' && m.code === '1234'), 'joined with a real code');
}));

test('the list is rebuilt only when the data changes', () => withClient(async c => {
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 1, 'rooms load');
  await c.page.evaluate(() => { window.markerRow = document.querySelector('#roomList .room-row'); });
  await wait(3600);
  assert.equal(await c.page.evaluate(() => window.markerRow === document.querySelector('#roomList .room-row')), true, 'unchanged poll leaves the row in place');
  c.setRooms([{ id: 'first', name: 'Spring Principal', locked: false, players: 0, places: 4, first: true }]);
  await until(async () => (await c.page.locator('#roomList .room-row').count()) === 1, 'changed data rebuilds');
  assert.equal(await c.page.evaluate(() => window.markerRow !== document.querySelector('#roomList .room-row')), true);
}));

test('returning to the start screen fetches the list at once', () => withClient(async c => {
  await c.page.locator('#name').fill('Ana');
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 1, 'rooms load');
  c.joinError = { code: 'full' };
  c.setRooms([
    { id: 'first', name: 'Spring Principal', locked: false, players: 0, places: 4, first: true },
    { id: 'fresh1', name: 'Fresh spring', locked: false, players: 0, places: 4 },
  ]);
  await c.page.locator('#play').click();
  await until(async () => (await text(c, '#roomMessage')).match(/cheia/i), 'refused');
  await until(async () => (await c.page.locator('#roomList').textContent()).includes('Fresh spring'), 'fresh list at once', 2500);
  c.joinError = null;
}));

test('a delete answered busy or room fetches the list at once', () => withClient(async c => {
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 3, 'rooms load');
  c.forceDelete = { status: 409, body: { error: 'busy' } };
  c.setRooms([
    { id: 'first', name: 'Spring Principal', locked: false, players: 0, places: 4, first: true },
    { id: 'other1', name: 'Other spring', locked: false, players: 0, places: 4 },
  ]);
  await c.page.locator('[aria-label="Apagar Spring vazia"]').click();
  await c.page.locator('#deleteConfirmBtn').click();
  await until(async () => (await text(c, '#deleteMessage')).match(/Ainda tem gente/i), 'busy message');
  await until(async () => (await c.page.locator('#roomList').textContent()).includes('Other spring'), 'busy refreshes at once', 2500);
  await c.page.locator('#deleteCancel').click();
  c.forceDelete = { status: 404, body: { error: 'room' } };
  await c.page.locator('[aria-label="Apagar Other spring"]').click();
  await c.page.locator('#deleteConfirmBtn').click();
  await until(async () => (await text(c, '#roomMessage')).match(/já foi apagada/i), 'room message');
  assert.equal(await c.page.locator('#deleteConfirm').isHidden(), true);
}));

test('the sheet title is the room name, Leave is quiet, and everything is reachable sideways', () => withClient(async c => {
  await c.join();
  const me = Object.values(c.state.players)[0];
  c.state.players.p2 = { ...me, id: 'p2', name: 'Leo', x: 1 };
  c.state.players.p3 = { ...me, id: 'p3', name: 'Mia', x: 2 };
  c.state.players.p4 = { ...me, id: 'p4', name: 'Tom', x: 3 };
  c.socket.send(JSON.stringify({ t: 'welcome', v: PROTOCOL, you: me.id, S: c.state, away: 0, room: { id: 'first', name: 'Spring Principal', code: '1234' }, lan: 'http://192.168.1.20:8377' }));
  await wait(150);
  await c.page.setViewportSize({ width: 667, height: 375 });
  await c.page.locator('#room').click();
  await until(() => c.page.locator('#roomSheet').isVisible(), 'room sheet');
  assert.equal(await text(c, '#roomSheetTitle'), 'Spring Principal');
  assert.match(await c.page.locator('#roomSheetBody').textContent(), /Código: 1234/);
  assert.equal(await c.page.locator('#roomSheetBody').getByRole('button', { name: 'Sair da sala' }).getAttribute('class'), 'secondary');
  await c.page.evaluate(() => { const sheet = document.querySelector('#roomSheet .sheet'); sheet.scrollTop = sheet.scrollHeight; });
  const box = await c.page.locator('#roomSheetBody').getByRole('button', { name: 'Sair da sala' }).boundingBox();
  assert.ok(box && box.y >= 0 && box.y + box.height <= 375, JSON.stringify(box));
}));

test('at 390x844 the main button and two rooms are visible without scrolling', () => withClient(async c => {
  await c.page.setViewportSize({ width: 390, height: 844 });
  await until(async () => (await c.page.locator('#roomList .room-row').count()) >= 2, 'rooms load');
  const play = await c.page.locator('#play').boundingBox();
  const second = await c.page.locator('#roomList .room-row').nth(1).boundingBox();
  assert.ok(play && play.y + play.height <= 844, JSON.stringify(play));
  assert.ok(second && second.y + second.height <= 844, JSON.stringify(second));
}));

test('long room names never push the counts, marks or the delete button out of the card', () => withClient(async c => {
  const wide = 'W'.repeat(24);
  c.setRooms([
    { id: 'first', name: 'Spring Principal', locked: false, players: 0, places: 4, first: true },
    { id: 'wide1', name: wide, locked: true, players: 0, places: 4 },
    { id: 'wide2', name: wide, locked: true, players: 4, places: 4 },
  ]);
  await c.page.evaluate(() => localStorage.setItem('room', JSON.stringify({ id: 'wide1', code: null })));
  await c.page.reload();
  await until(async () => (await c.page.locator('#roomList .room-row').count()) === 3, 'rooms load');
  for (const width of [320, 375, 390]) {
    await c.page.setViewportSize({ width, height: 667 });
    const bad = await c.page.evaluate(() => {
      const card = document.querySelector('#join').getBoundingClientRect(), row = document.querySelector('.room-row').getBoundingClientRect();
      return [...document.querySelectorAll('#play, #roomList *')].filter((e) => { const b = e.getBoundingClientRect(); return b.left < card.left || b.right > Math.min(card.right, row.right + 1); }).map((e) => e.className);
    });
    assert.deepEqual(bad, [], `${width} wide`);
    const cut = await c.page.evaluate(() => [...document.querySelectorAll('#play, .room-name')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.textContent));
    assert.deepEqual(cut, [], `names cut at ${width}`);
  }
}));

test('without the list, Play enters no room and says why', () => withClient(async c => {
  await c.page.route('**/api/rooms', (route) => route.abort());
  await c.page.evaluate(() => localStorage.setItem('room', JSON.stringify({ id: 'ab12cd34', code: '1234' })));
  await c.page.reload();
  await c.page.locator('#name').fill('Ana');
  await c.page.locator('#play').click();
  await until(async () => /carregar as salas/.test(await text(c, '#roomMessage')), 'explained');
  await wait(300);
  assert.equal(c.messages.filter(m => m.t === 'join').length, 0);
  assert.match(await c.page.evaluate(() => localStorage.getItem('room')), /ab12cd34/, 'the last room is still remembered');
  await c.page.unroute('**/api/rooms');
  await until(async () => (await text(c, '#play')) === 'Jogar em Spring do Leo', 'recovers by itself');
  assert.equal(await text(c, '#roomMessage'), '', 'the message goes when the trouble is over');
  c.errors.length = 0;
}));

test('a double tap makes one room and opens one connection', () => withClient(async c => {
  const twice = (id) => c.page.evaluate((id) => { const b = document.querySelector(id); b.click(); b.click(); }, id);
  await c.page.route('**/api/rooms', async (route) => { if (route.request().method() === 'POST') await wait(300); await route.continue(); });
  await c.page.locator('#name').fill('Ana');
  await c.page.locator('#newRoom').click();
  await twice('#createRoom');
  await until(() => c.messages.some(m => m.t === 'join'), 'joined');
  await wait(500);
  assert.equal(c.httpLog.filter(r => r.method === 'POST').length, 1);
  assert.equal(c.messages.filter(m => m.t === 'join').length, 1);
  await c.page.reload();
  await until(async () => /Jogar em/.test(await text(c, '#play')), 'list again');
  await twice('#play');
  await wait(500);
  assert.equal(c.messages.filter(m => m.t === 'join').length, 2);
  assert.equal(await c.page.locator('#error').isHidden(), true);
}));

test('a refused reconnect closes the open sheet; the invited row needs no code; deleting asks for all 4 digits', () => withClient(async c => {
  const origin = await c.page.evaluate(() => location.origin);
  await c.page.goto(`${origin}/?room=ab12cd34&code=1234`);
  await c.page.locator('#name').fill('Ana');
  await until(async () => (await text(c, '#play')) === 'Jogar em Spring do Leo', 'invited');
  await row(c, 'Spring do Leo').click();
  await until(() => c.messages.some(m => m.t === 'join' && m.code === '1234'), 'the row uses the invitation');
  await until(() => c.page.evaluate(() => !document.querySelector('#game').hidden), 'in the game');
  await wait(200);
  await c.page.locator('#room').click();
  c.setRooms([{ id: 'first', name: 'Spring Principal', locked: false, players: 0, places: 4, first: true }, { id: 'lock1', name: 'Secreta', locked: true, players: 0, places: 4 }]);
  c.socket.close();
  await until(() => c.page.locator('#start').isVisible(), 'back at the start');
  assert.equal(await c.page.locator('#roomSheet').isHidden(), true);
  assert.match(await text(c, '#roomMessage'), /não existe mais/);
  await until(async () => (await c.page.locator('#roomList').textContent()).includes('Secreta'), 'new list');
  await c.page.locator('[aria-label="Apagar Secreta"]').click();
  await c.page.locator('#deleteCode').fill('12');
  await c.page.locator('#deleteConfirmBtn').click();
  assert.match(await text(c, '#deleteMessage'), /4 números/);
  assert.equal(c.httpLog.filter(r => r.url.includes('/delete')).length, 0);
}));

const season = (c, id) => c.page.locator(`#newRoomSeason [data-place=${id}]`);
const placeLabel = (c) => c.page.locator('#play').getAttribute('data-place-label');

test('making a room: the season is a radio group, spring first, and the beach is sent and said', () => withClient(async c => {
  await c.page.locator('#name').fill('Ana');
  await c.page.locator('#newRoom').click();
  await until(() => c.page.locator('#newRoomPanel').isVisible(), 'new room panel');
  assert.equal(await c.page.getByRole('radiogroup', { name: 'ONDE COMEÇAR?' }).getByRole('radio').count(), 3);
  assert.equal(await c.page.getByRole('radio', { name: 'Nível 1 · Primavera, Fácil' }).getAttribute('aria-checked'), 'true');
  assert.equal(await season(c, 'summer').getAttribute('aria-checked'), 'false');
  assert.equal(await text(c, '#newRoomAbout'), 'Cuidem juntos de uma fonte termal.');
  // The keyboard moves the choice as in any radio group, and Enter chooses without making the room.
  await season(c, 'spring').focus();
  await c.page.keyboard.press('ArrowRight');
  assert.equal(await season(c, 'summer').getAttribute('aria-checked'), 'true');
  assert.equal(await c.page.evaluate(() => document.activeElement.dataset.place), 'summer');
  await c.page.keyboard.press('ArrowRight');
  assert.equal(await season(c, 'autumn').getAttribute('aria-checked'), 'true');
  await c.page.keyboard.press('ArrowRight');
  assert.equal(await season(c, 'spring').getAttribute('aria-checked'), 'true');
  await season(c, 'summer').press('Enter');
  assert.equal(await text(c, '#newRoomAbout'), 'Cuidem juntos de uma praia.');
  assert.equal(await text(c, '#createRoom'), 'Criar sala na praia');
  assert.equal(c.httpLog.length, 0);
  await c.page.locator('#newRoomCancel').click();
  await c.page.locator('#newRoom').click();
  assert.equal(await season(c, 'spring').getAttribute('aria-checked'), 'true', 'spring again');
  assert.equal(await text(c, '#createRoom'), 'Criar sala');
  await season(c, 'summer').click();
  await c.page.locator('#newRoomLocked').click();
  await c.page.locator('#newRoomCode').fill('9876');
  await c.page.locator('#createRoom').click();
  await until(() => c.page.evaluate(() => !document.querySelector('#game').hidden), 'joined the beach room');
  const post = c.httpLog.find(r => r.url === '/api/rooms' && r.method === 'POST');
  assert.deepEqual(JSON.parse(post.body), { name: 'Spring de Ana', code: '9876', place: 'summer' });
}));

test('every row says where its room is, same names are told apart, and unknown places say nothing', () => withClient(async c => {
  const room = (id, name, more) => ({ id, name, locked: false, players: 0, places: 4, ...more });
  c.setRooms([
    room('first', 'Spring Principal', { first: true, place: 'spring' }), room('beach1', 'Spring do Leo', { place: 'summer' }),
    room('leo2', 'Spring do Leo', { place: 'spring' }), room('later1', 'Spring de outono', { place: 'winter' }), room('old1', 'Spring antiga'),
  ]);
  await c.page.evaluate(() => localStorage.setItem('room', JSON.stringify({ id: 'beach1', code: null })));
  await c.page.reload();
  await until(async () => (await c.page.locator('#roomList .room-row').count()) === 5, 'rooms load');
  const tags = await c.page.locator('#roomList .room-row').evaluateAll(rows => rows.map(r => r.querySelector('.place-tag')?.textContent ?? null));
  assert.deepEqual(tags, ['Nível 1 · Primavera', 'Nível 2 · Verão', 'Nível 1 · Primavera', null, null]);
  assert.equal(await c.page.locator('.place-tag svg').count(), 3, 'each tag has its little picture');
  assert.equal(await c.page.getByRole('button', { name: 'Spring do Leo, Nível 2 · Verão' }).count(), 1);
  assert.equal(await text(c, '#play'), 'Jogar em Spring do Leo');
  assert.equal(await placeLabel(c), 'Nível 2 · Verão', 'the main button says where it leads');
  assert.equal(await text(c, '.intro'), 'Cuidem juntos de uma praia.');
  // The room travels: the next poll says so.
  c.setRooms([room('beach1', 'Spring do Leo', { place: 'spring' })]);
  await until(async () => (await placeLabel(c)) === 'Nível 1 · Primavera', 'the list follows');
  assert.equal(await text(c, '.intro'), 'Cuidem juntos de uma fonte termal.');
  c.setRooms([room('beach1', 'Spring do Leo', { place: 'winter' })]);
  await until(async () => (await placeLabel(c)) === null, 'an unknown place says nothing');
  assert.equal(await c.page.locator('.place-tag').count(), 0);
}));
