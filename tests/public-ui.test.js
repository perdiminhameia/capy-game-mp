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
    await t.page.waitForFunction(() => localStorage.getItem('room'));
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
    await t.page.waitForFunction(id => JSON.parse(localStorage.getItem('room') || 'null')?.id === id, first.id);
    assert.equal(t.messages.find(m => m.t === 'join').room, first.id);
    await t.page.evaluate(([a,b]) => localStorage.setItem('myRooms', JSON.stringify([a,b])), [first,second]);
    await t.page.goto(new URL('/', t.page.url()).href);
    await t.page.waitForSelector('.public-room-row');
    await t.page.screenshot({ path: 'tests/out/public-returning.png', fullPage: true });
    t.page.once('dialog', d => d.accept());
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
    for (const [code, text] of Object.entries({ crowded: 'muita gente', wait: 'Muitas tentativas', full: 'está cheia', room: 'não existe mais' })) {
      t.joinError = { code };
      await t.page.goto(new URL(`/?room=${first.id}`, t.page.url()).href);
      await t.page.waitForFunction(() => document.querySelector('#play').textContent.includes('Lua'));
      if (code === 'room') t.setRooms([]);
      await t.page.locator('#play').click();
      await t.page.waitForFunction(() => !document.querySelector('#start').hidden && document.querySelector('#roomMessage').textContent.length > 0);
      assert.ok((await t.page.locator('#roomMessage').innerText()).includes(text));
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
    await t.page.waitForFunction(() => localStorage.getItem('room'));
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

test('new room name is shown and can be changed; a refused new room is remembered for retry', async () => {
  const t = await setup({ publicMode: true });
  try {
    const before = await t.page.locator('#madeUpRoomName').innerText();
    await t.page.locator('#anotherRoomName').click();
    const after = await t.page.locator('#madeUpRoomName').innerText();
    assert.ok(ROOM_NAMES.includes(after)); assert.notEqual(before, after);
    t.joinError = { code: 'crowded' };
    await t.page.locator('#play').click();
    await t.page.waitForFunction(() => document.querySelector('#roomMessage').textContent.includes('muita gente'));
    assert.equal(JSON.parse(t.httpLog.find(x => x.url === '/api/rooms').body).name, after);
    const saved = await t.page.evaluate(() => JSON.parse(localStorage.getItem('myRooms')));
    assert.equal(saved[0].name, after);
    t.joinError = null;
    await t.page.locator('#play').click();
    await t.page.waitForFunction(() => !document.querySelector('#game').hidden);
    assert.equal(t.httpLog.filter(x => x.url === '/api/rooms').length, 1);
  } finally { await t.close(); }
});

test('tap on invitation does not wait for lookup and never creates another room', async () => {
  const t = await setup({ publicMode: true });
  try {
    await t.page.route('**/api/rooms/find', () => {});
    await t.page.goto(new URL(`/?room=${first.id}`, t.page.url()).href);
    await t.page.locator('#play').click();
    await t.page.waitForFunction(() => document.querySelector('#roomMessage').textContent.includes('não existe'));
    assert.equal(t.messages.find(m => m.t === 'join').room, first.id);
    assert.equal(t.httpLog.filter(x => x.url === '/api/rooms').length, 0);
  } finally { await t.close(); }
});

test('what the server says stays: an update, a full room and a room that is gone, also while lookups fail', async () => {
  const t = await setup({ publicMode: true });
  try {
    t.setRooms([first, second]);
    await t.page.route('**/api/rooms/find', route => route.abort());
    await t.page.evaluate(rooms => localStorage.setItem('myRooms', JSON.stringify(rooms)), [first, second]);
    await t.page.reload();
    await t.page.waitForFunction(() => document.querySelector('#roomMessage').textContent.includes('procurar'));
    const tap = async (code, text) => {
      t.joinError = { code };
      await t.page.locator('#play').click();
      await t.page.waitForFunction(x => document.querySelector('#roomMessage').textContent.includes(x), text);
    };
    await tap('full', 'está cheia');
    await t.page.waitForTimeout(6000); // the next lookup has failed meanwhile
    assert.match(await t.page.locator('#roomMessage').innerText(), /está cheia/);
    await tap('room', 'não existe mais');
    const kept = () => t.page.evaluate(() => JSON.parse(localStorage.getItem('myRooms')).map(r => r.id));
    assert.deepEqual(await kept(), [first.id, second.id], 'only a lookup lets go of a room');
    await t.page.unroute('**/api/rooms/find');
    await tap('room', 'Não consegui abrir essa sala agora'); // it exists, but the server cannot open it
    assert.deepEqual(await kept(), [first.id, second.id]);
    t.setRooms([second]);
    await tap('room', 'não existe mais');
    await t.page.waitForFunction(() => JSON.parse(localStorage.getItem('myRooms')).length === 1);
    assert.deepEqual(await kept(), [second.id]);
    await tap('bad', 'Não deu para entrar');
    t.joinError = { code: 'version' };
    await t.page.locator('#play').click();
    await t.page.waitForSelector('#error:visible');
    await t.page.waitForTimeout(10500);
    assert.match(await t.page.locator('#errorTitle').innerText(), /atualizado/);
    assert.equal(await t.page.locator('#error').isVisible(), true);
  } finally { await t.close(); }
});

test('from an invitation to another room and back', async () => {
  const t = await setup({ publicMode: true });
  try {
    t.setRooms([first]);
    await t.page.goto(new URL(`/?room=${first.id}`, t.page.url()).href);
    await t.page.waitForFunction(() => document.querySelector('#play').textContent.includes('Lua'));
    await t.page.getByRole('button', { name: 'Começar outra sala' }).click();
    assert.equal(await t.page.locator('#inviteText').isVisible(), false);
    assert.equal((await t.page.locator('#play').innerText()).trim(), 'Começar a jogar');
    await t.page.getByRole('button', { name: 'Voltar' }).click();
    assert.match(await t.page.locator('#inviteText').innerText(), /Lua/);
    assert.match(await t.page.locator('#play').innerText(), /Lua/);
  } finally { await t.close(); }
});

test('invitation survives privacy page; invalid invitation does not', async () => {
  const t = await setup({ publicMode: true });
  try {
    t.setRooms([first]);
    await t.page.goto(new URL(`/?room=${first.id}`, t.page.url()).href);
    await t.page.locator('.privacy-link').click();
    assert.match(await t.page.locator('#backToGame').getAttribute('href'), new RegExp(first.id));
    await t.page.locator('#backToGame').click();
    assert.equal(new URL(t.page.url()).searchParams.get('room'), first.id);
    await t.page.goto(new URL('/privacidade?room=bad', t.page.url()).href);
    assert.equal(await t.page.locator('#backToGame').getAttribute('href'), '/');
    assert.match(await t.page.locator('body').innerText(), /carinhas/);
  } finally { await t.close(); }
});

test('room removal needs confirmation and preserves rooms added by another tab', async () => {
  const t = await setup({ publicMode: true });
  try {
    t.setRooms([first, second]);
    await t.page.evaluate(a => localStorage.setItem('myRooms', JSON.stringify([a])), first);
    await t.page.reload();
    await t.page.waitForSelector('.public-room-row');
    t.page.once('dialog', d => d.dismiss());
    await t.page.locator(`[aria-label="Tirar ${first.name} desta lista"]`).click();
    assert.equal(await t.page.locator('.public-room-row').count(), 1);
    await t.page.evaluate(([a,b]) => localStorage.setItem('myRooms', JSON.stringify([a,b])), [first, second]);
    t.page.once('dialog', d => d.accept());
    await t.page.locator(`[aria-label="Tirar ${first.name} desta lista"]`).click();
    assert.deepEqual(await t.page.evaluate(() => JSON.parse(localStorage.getItem('myRooms')).map(r => r.id)), [second.id]);
  } finally { await t.close(); }
});

test('requests time out and lookup retries; buttons cannot repeat a creation', async () => {
  const t = await setup({ publicMode: true });
  try {
    t.setRooms([first]);
    await t.page.addInitScript(() => {
      const original = window.fetch;
      window.fetch = (url, options) => {
        const key = url === '/api/rooms/find' ? 'hangFind' : url === '/api/rooms' ? 'hangCreate' : null;
        if (key && sessionStorage.getItem(key) === 'yes') {
          sessionStorage.removeItem(key);
          return new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(new Error('aborted'))));
        }
        return original(url, options);
      };
    });
    await t.page.evaluate(room => { localStorage.setItem('myRooms', JSON.stringify([room])); sessionStorage.setItem('hangFind', 'yes'); }, first);
    await t.page.reload();
    await t.page.waitForFunction(() => document.querySelector('#roomMessage').textContent.includes('procurar'), null, { timeout: 8000 });
    await t.page.waitForFunction(() => !document.querySelector('#roomMessage').textContent, null, { timeout: 12000 });
    await t.page.evaluate(() => { localStorage.removeItem('myRooms'); sessionStorage.setItem('hangCreate', 'yes'); });
    await t.page.reload();
    await t.page.locator('#play').click();
    assert.equal(await t.page.locator('#play').innerText(), 'Só um instante…');
    assert.equal(await t.page.locator('#play').isDisabled(), true);
    await t.page.waitForFunction(() => document.querySelector('#roomMessage').textContent.includes('criar'), null, { timeout: 8000 });
    assert.equal(await t.page.locator('#play').isEnabled(), true);
  } finally { await t.close(); }
});

test('the first welcome has a deadline but a made room is retained', async () => {
  const t = await setup({ publicMode: true });
  try {
    t.suppressWelcome = true;
    await t.page.locator('#play').click();
    await t.page.waitForFunction(() => !document.querySelector('#start').hidden && document.querySelector('#roomMessage').textContent.includes('conexão'), null, { timeout: 13000 });
    assert.equal(await t.page.evaluate(() => JSON.parse(localStorage.getItem('myRooms')).length), 1);
    t.suppressWelcome = false;
    await t.page.locator('#play').click();
    await t.page.waitForFunction(() => !document.querySelector('#game').hidden);
    assert.equal(t.httpLog.filter(x => x.url === '/api/rooms').length, 1);
  } finally { await t.close(); }
});

test('public screens fit and are photographed on both phone sizes', async () => {
  const t = await setup({ publicMode: true });
  const third = { id: 'abcdefghijklmn34', name: 'Spring do Abraço', players: 0, places: 4 };
  try {
    t.setRooms([first, second, third]);
    const root = new URL('/', t.page.url()).href;
    const shot = async (size, name) => t.page.screenshot({ path: `tests/out/public-${size}-${name}.png`, fullPage: true });
    const fits = async () => {
      const geometry = await t.page.evaluate(() => {
        const card = document.querySelector('#join').getBoundingClientRect();
        const play = document.querySelector('#play').getBoundingClientRect();
        const colors = [...document.querySelectorAll('.color')].map(b => { const r = b.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
        return { card: { top: card.top, bottom: card.bottom }, play: { top: play.top, bottom: play.bottom }, colors };
      });
      assert.ok(geometry.play.top >= geometry.card.top && geometry.play.bottom <= geometry.card.bottom, JSON.stringify(geometry));
      assert.ok(geometry.colors.every(c => c.width >= 44 && c.height >= 44));
      assert.ok((await t.page.locator('.privacy-link').boundingBox()).height >= 44);
      assert.deepEqual([...new Set(geometry.colors.map(c => Math.round(c.y)))].map(y => geometry.colors.filter(c => Math.round(c.y) === y).length), [3, 3]);
    };
    for (const [size, width, height] of [['320', 320, 568], ['375', 375, 667]]) {
      await t.page.setViewportSize({ width, height });
      await t.page.goto(root);
      await t.page.evaluate(() => localStorage.clear()); await t.page.reload();
      await fits(); await shot(size, 'first');
      await t.page.evaluate(() => { document.querySelector('#roomMessage').textContent = 'Não deu para criar a sala. Tente de novo.'; });
      await fits(); await shot(size, 'message');
      await t.page.goto(`${root}?room=${first.id}`);
      await t.page.waitForFunction(() => document.querySelector('#inviteText').textContent.includes('Lua'));
      await fits(); await shot(size, 'invitation');
      await t.page.evaluate(([a,b,c]) => localStorage.setItem('myRooms', JSON.stringify([a,b,c])), [first, second, third]);
      await t.page.goto(root); await t.page.waitForSelector('.public-room-row');
      await fits(); await shot(size, 'returning');
      await t.page.evaluate(() => localStorage.removeItem('room'));
      await t.page.locator('#play').click();
      await t.page.waitForFunction(id => JSON.parse(localStorage.getItem('room') || 'null')?.id === id, first.id);
      await t.page.locator('#room').click(); await shot(size, 'sheet');
      await t.page.goto(new URL('/privacidade', root).href); await shot(size, 'privacy');
    }
  } finally { await t.close(); }
});

test('remembering a new room merges with another tab and the last room is entered while lookup hangs', async () => {
  const t = await setup({ publicMode: true });
  try {
    t.setRooms([first, second]);
    await t.page.addInitScript(() => {
      const original = window.fetch;
      window.fetch = (url, options) => url === '/api/rooms/find' && sessionStorage.getItem('hang') === 'yes'
        ? new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(new Error('aborted'))))
        : original(url, options);
    });
    await t.page.evaluate(room => { localStorage.setItem('myRooms', JSON.stringify([room])); sessionStorage.setItem('hang', 'yes'); }, first);
    await t.page.reload();
    assert.equal(await t.page.locator('#publicLookup').innerText(), 'Só um instante…');
    await t.page.evaluate(([a,b]) => localStorage.setItem('myRooms', JSON.stringify([a,b])), [first, second]);
    await t.page.locator('#play').click();
    await t.page.waitForFunction(id => JSON.parse(localStorage.getItem('room') || 'null')?.id === id, first.id);
    assert.equal(t.messages.find(m => m.t === 'join').room, first.id);
    assert.deepEqual(await t.page.evaluate(() => JSON.parse(localStorage.getItem('myRooms')).map(r => r.id)), [first.id, second.id]);
  } finally { await t.close(); }
});
