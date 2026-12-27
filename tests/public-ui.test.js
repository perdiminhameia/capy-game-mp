import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './ui-helpers.js';
import { PLAYER_NAMES, ROOM_NAMES } from '../shared/names.js';
import { mkdir } from 'node:fs/promises';

const first = { id: 'abcdefghijklmnop', name: 'Spring da Lua Cheia', players: 0, places: 4 };
const second = { id: 'abcdefghijklmn12', name: 'Spring da Brisa', players: 0, places: 4 };

test('public first visit, one tap, names, room sheet and screenshots', async () => {
  const t = await setup({ publicMode: true });
  try {
    await mkdir('tests/out', { recursive: true });
    await t.page.screenshot({ path: 'tests/out/public-first.png', fullPage: true });
    assert.equal(await t.page.locator('input:visible:not([readonly]), textarea:visible:not([readonly])').count(), 0);
    assert.equal(await t.page.locator('#roomsSection:visible').count(), 0);
    await t.page.locator('#play').click();
    await t.page.waitForFunction(() => !document.querySelector('#game').hidden);
    await t.page.waitForFunction(() => localStorage.getItem('myRooms'));
    const post = t.httpLog.find(x => x.url === '/api/rooms');
    assert.ok(ROOM_NAMES.includes(JSON.parse(post.body).name));
    assert.ok(PLAYER_NAMES.includes(t.messages.find(m => m.t === 'join').name));
    await t.page.locator('#room').click();
    await t.page.screenshot({ path: 'tests/out/public-sheet.png', fullPage: true });
    assert.equal(await t.page.locator('#roomSheet input[readonly]').count(), 1);
    await t.page.goto(new URL('/privacidade', t.page.url()).href);
    await t.page.screenshot({ path: 'tests/out/public-privacy.png', fullPage: true });
    assert.match(await t.page.locator('body').innerText(), /{{CONTACT}}/);
  } finally { await t.close(); }
});

test('invitation, missing room, remembered rooms and removal', async () => {
  const t = await setup({ publicMode: true });
  try {
    t.setRooms([first, second]);
    await t.page.goto(new URL(`/?room=${first.id}`, t.page.url()).href);
    await t.page.waitForFunction(() => document.querySelector('#inviteText').textContent.includes('Lua'));
    await t.page.screenshot({ path: 'tests/out/public-invitation.png', fullPage: true });
    await t.page.locator('#play').click();
    await t.page.waitForFunction(() => !document.querySelector('#game').hidden);
    assert.equal(t.messages.find(m => m.t === 'join').room, first.id);
    await t.page.evaluate(([a,b]) => localStorage.setItem('myRooms', JSON.stringify([a,b])), [first,second]);
    await t.page.goto(new URL('/', t.page.url()).href);
    await t.page.waitForSelector('.public-room-row');
    await t.page.screenshot({ path: 'tests/out/public-returning.png', fullPage: true });
    await t.page.locator(`[aria-label="Tirar ${second.name} desta lista"]`).click();
    assert.equal(await t.page.locator('.public-room-row').count(), 1);
    await t.page.goto(new URL('/?room=zzzzzzzzzzzzzzzz', t.page.url()).href);
    await t.page.waitForFunction(() => document.querySelector('#roomMessage').textContent.includes('não existe'));
    await t.page.setViewportSize({ width: 320, height: 568 });
    await t.page.screenshot({ path: 'tests/out/public-tiny.png', fullPage: true });
  } finally { await t.close(); }
});

test('friendly join errors', async () => {
  const t = await setup({ publicMode: true });
  try {
    t.setRooms([first]);
    for (const code of ['crowded', 'wait', 'full', 'room']) {
      t.joinError = { code };
      await t.page.goto(new URL(`/?room=${first.id}`, t.page.url()).href);
      await t.page.locator('#play').click();
      await t.page.waitForFunction(() => !document.querySelector('#start').hidden && document.querySelector('#roomMessage').textContent.length > 0);
      assert.ok(await t.page.locator('#roomMessage').innerText());
    }
  } finally { await t.close(); }
});

test('a double tap creates one room, and storage being unavailable does not stop play', async () => {
  const t = await setup({ publicMode: true });
  try {
    await t.page.addInitScript(() => Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('blocked'); } }));
    await t.page.reload();
    await t.page.evaluate(() => { const form = document.querySelector('#join'); form.requestSubmit(); form.requestSubmit(); });
    await t.page.waitForFunction(() => !document.querySelector('#game').hidden);
    assert.equal(t.httpLog.filter(x => x.url === '/api/rooms').length, 1);
    await t.page.waitForFunction(() => localStorage.getItem('myRooms'));
    assert.equal(t.messages.filter(m => m.t === 'join').length, 1);
  } finally { await t.close(); }
});

test('lookup failure keeps remembered rooms and offers a retry', async () => {
  const t = await setup({ publicMode: true });
  try {
    await t.page.evaluate(room => localStorage.setItem('myRooms', JSON.stringify([room])), first);
    await t.page.route('**/api/rooms/find', route => route.abort());
    await t.page.reload();
    await t.page.waitForFunction(() => document.querySelector('#roomMessage').textContent.includes('procurar'));
    assert.equal(await t.page.evaluate(() => JSON.parse(localStorage.getItem('myRooms')).length), 1);
    assert.match(await t.page.locator('#play').innerText(), /Lua/);
  } finally { await t.close(); }
});
