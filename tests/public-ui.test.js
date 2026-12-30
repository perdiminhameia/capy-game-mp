import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './ui-helpers.js';
import { early } from './fixtures.js';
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
    assert.equal(JSON.parse(post.body).place, undefined, 'spring is left out');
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
    await t.page.waitForFunction(() => document.querySelector('.privacy-link').getAttribute('href').includes('room=')); // the page's script ran
    await t.page.locator('.privacy-link').click();
    await t.page.waitForLoadState('load'); // the page's own script gives the way back its room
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
      assert.deepEqual([...new Set(geometry.colors.map(c => Math.round(c.y)))].map(y => geometry.colors.filter(c => Math.round(c.y) === y).length), [6]);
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

const tagsOf = page => page.locator('.public-room-row').evaluateAll(rows => rows.map(r => r.querySelector('.place-tag')?.textContent ?? null));
const remembered = page => page.evaluate(() => JSON.parse(localStorage.getItem('myRooms')));
// What this phone remembers, without the safety copy bringing back older rooms.
async function keep(page, rooms) {
  await page.evaluate(list => { localStorage.clear(); localStorage.setItem('kept', '1'); localStorage.setItem('myRooms', JSON.stringify(list)); }, rooms);
}

test('a first visit may begin at the beach: the choice, the words that follow it and what is sent', async () => {
  const t = await setup({ publicMode: true });
  try {
    await mkdir('tests/out', { recursive: true });
    const p = t.page, summer = p.getByRole('radio', { name: 'Nível 2 · Verão, Médio' });
    assert.equal(await p.getByRole('radiogroup', { name: 'ONDE COMEÇAR?' }).getByRole('radio').count(), 3);
    assert.equal(await p.getByRole('radio', { name: 'Nível 1 · Primavera, Fácil' }).getAttribute('aria-checked'), 'true');
    assert.equal(await p.locator('.season svg.scene').count(), 2);
    assert.equal(await p.locator('.intro').textContent(), 'Cuidem juntos de uma fonte termal.');
    await summer.click();
    assert.equal(await summer.getAttribute('aria-checked'), 'true');
    assert.equal(await p.locator('.intro').textContent(), 'Cuidem juntos de uma praia.');
    assert.equal((await p.locator('#play').textContent()).trim(), 'Começar na praia');
    const [a, b] = await p.locator('.season').evaluateAll(cards => cards.map(c => c.getBoundingClientRect().width));
    assert.ok(Math.abs(a - b) < 1, 'the chosen card keeps its size');
    await p.screenshot({ path: 'tests/out/public-first-summer.png' });
    await p.locator('#play').click();
    await p.waitForFunction(() => window.localStorage.getItem('room'));
    assert.deepEqual(Object.keys(JSON.parse(t.httpLog.find(x => x.url === '/api/rooms').body)).sort(), ['name', 'place']);
    assert.equal(JSON.parse(t.httpLog.find(x => x.url === '/api/rooms').body).place, 'summer');
    assert.equal((await remembered(p))[0].place, 'summer');
  } finally { await t.close(); }
});

test('remembered rooms say where they are before and after the lookup, also old and odd entries', async () => {
  const t = await setup({ publicMode: true });
  try {
    const p = t.page;
    const rooms = [
      { id: 'abcdefghijklmnop', name: 'Spring da Brisa', place: 'summer' }, { id: 'abcdefghijklmn12', name: 'Spring da Brisa', place: 'spring' },
      { id: 'abcdefghijklmn34', name: 'Spring do Abraço' }, { id: 'abcdefghijklmn56', name: 'Spring do Luar', place: 'winter' }, { id: 'abcdefghijklmn78', name: 'Spring do Lago Azul', place: ['summer'] },
    ];
    await p.route('**/api/rooms/find', () => {});
    await keep(p, rooms);
    await p.reload();
    await p.waitForSelector('.public-room-row');
    assert.deepEqual(await tagsOf(p), ['Nível 2 · Verão', 'Nível 1 · Primavera', null, null, null]);
    assert.equal(await p.locator('#play').getAttribute('data-place-label'), 'Nível 2 · Verão');
    assert.equal(await p.locator('.intro').textContent(), 'Cuidem juntos de uma praia.');
    assert.equal(await p.locator('#publicSeason').isVisible(), false, 'nothing to choose: the button continues');
    await p.screenshot({ path: 'tests/out/public-remembered.png' });
    // The lookup knows better; a room it says nothing about keeps what was known, a place nobody knows is let go.
    const found = (id, place) => ({ ...rooms.find(r => r.id === id), place, players: 0, places: 4 });
    t.setRooms([found(rooms[0].id, undefined), found(rooms[1].id, 'summer'), found(rooms[2].id, 'spring'), found(rooms[3].id, 'winter'), found(rooms[4].id, 'summer')]);
    await p.unroute('**/api/rooms/find'); // lets the hanging request through, so the server must know the rooms by now
    await p.reload();
    await p.waitForFunction(() => document.querySelectorAll('.place-tag').length === 4);
    assert.deepEqual(await tagsOf(p), ['Nível 2 · Verão', 'Nível 2 · Verão', 'Nível 1 · Primavera', null, 'Nível 2 · Verão']);
    assert.deepEqual((await remembered(p)).map(r => r.place), ['summer', 'summer', 'spring', undefined, 'summer']);
    t.setRooms([found(rooms[0].id, 'winter')]);
    await p.reload();
    await p.waitForFunction(() => document.querySelectorAll('.public-room-row').length === 1 && !document.querySelector('.place-tag'));
    assert.equal(await p.locator('#play').getAttribute('data-place-label'), null);
    assert.equal(await p.locator('.intro').textContent(), 'Cuidem juntos de uma fonte termal.');
  } finally { await t.close(); }
});

test('an invitation to a beach says so, a new room from there is spring again, and a journey is remembered', async () => {
  const t = await setup({ publicMode: true, stubWorld: true });
  try {
    const p = t.page;
    t.setRooms([{ ...first, place: 'summer' }]);
    await p.goto(new URL(`/?room=${first.id}`, p.url()).href);
    await p.waitForFunction(() => document.querySelector('#play').dataset.placeLabel === 'Nível 2 · Verão');
    assert.equal(await p.locator('.intro').textContent(), 'Cuidem juntos de uma praia.');
    await p.getByRole('button', { name: 'Começar outra sala' }).click();
    assert.equal(await p.getByRole('radio', { name: 'Nível 1 · Primavera, Fácil' }).getAttribute('aria-checked'), 'true');
    assert.equal(await p.locator('#play').getAttribute('data-place-label'), null);
    assert.equal(await p.locator('.intro').textContent(), 'Cuidem juntos de uma fonte termal.');
    await p.getByRole('radio', { name: 'Nível 2 · Verão, Médio' }).click();
    await p.getByRole('button', { name: 'Voltar' }).click();
    await p.getByRole('button', { name: 'Começar outra sala' }).click();
    assert.equal(await p.getByRole('radio', { name: 'Nível 1 · Primavera, Fácil' }).getAttribute('aria-checked'), 'true');
    await p.getByRole('button', { name: 'Voltar' }).click();
    await p.locator('#play').click();
    await p.waitForFunction(() => window.worldTrace?.view?.place === 'summer');
    assert.equal((await remembered(p))[0].place, 'summer');
    t.state = { ...early(), place: 'spring', open: ['summer'], players: t.state.players };
    t.snap([{ e: 'arrive', place: 'spring' }]);
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('myRooms'))[0].place === 'spring');
  } finally { await t.close(); }
});

test('the menu fits every phone, upright and sideways: nothing cut, the main button in sight, the end in reach', async () => {
  const t = await setup({ publicMode: true });
  try {
    const p = t.page, root = new URL('/', p.url()).href;
    const rooms = ['Spring das Borboletas', 'Spring dos Beija-flores', 'Spring das Cerejeiras', 'Spring da Brisa', 'Spring da Brisa', 'Spring do Arco-íris', 'Spring do Abraço', 'Spring do Lago Azul']
      .map((name, i) => ({ id: `abcdefghijklmn0${i}`, name, place: i % 2 ? 'summer' : 'spring', players: 0, places: 4 }));
    t.setRooms(rooms);
    const fits = async (what) => {
      const bad = await p.evaluate(() => {
        const start = document.querySelector('#start'), card = document.querySelector('#join').getBoundingClientRect(), play = document.querySelector('#play').getBoundingClientRect(), out = [];
        if (start.scrollWidth > start.clientWidth) out.push('scrolls sideways');
        if (play.top < 0 || play.bottom > innerHeight) out.push('the main button is out of sight');
        for (const e of document.querySelectorAll('#join button, #join .room-name, #join .season-words, #join .place-tag, .privacy-link')) {
          const b = e.getBoundingClientRect();
          if (!b.width) continue;
          // (A chosen season card has its tick over the corner: its words are looked at instead.)
          if (b.left < card.left || b.right > card.right || b.bottom > card.bottom || !e.matches('.season') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') out.push(e.textContent || e.className);
          if (e.matches('.season-words')) { const c = e.parentElement.getBoundingClientRect(); if (b.left < c.left + 2 || b.right > c.right - 2) out.push(`out of its card: ${e.textContent}`); }
          if (e.matches('button') && b.height < 44) out.push(`small: ${e.textContent || e.className}`);
        }
        start.scrollTop = start.scrollHeight;
        const last = document.querySelector('.privacy-link').getBoundingClientRect();
        if (last.bottom > innerHeight) out.push('the end is out of reach');
        start.scrollTop = 0;
        return out;
      });
      assert.deepEqual(bad, [], what);
    };
    for (const [width, height] of [[320, 568], [375, 667], [390, 844], [568, 320], [667, 375]]) {
      await p.setViewportSize({ width, height });
      for (const n of [0, 1, 3, 8]) {
        await p.goto(root); await keep(p, rooms.slice(0, n)); await p.reload();
        await p.waitForFunction(n => document.querySelectorAll('.public-room-row').length === n && document.querySelector('#publicLookup').hidden, n);
        await fits(`${width}x${height}, ${n} rooms`);
        await p.screenshot({ path: `tests/out/public-menu-${width}x${height}-${n}.png` });
      }
      await p.getByRole('button', { name: 'Começar outra sala' }).click();
      await fits(`${width}x${height}, another room`);
      await p.goto(`${root}?room=${rooms[1].id}`);
      await p.waitForFunction(() => document.querySelector('#inviteText').textContent.includes('Beija'));
      await fits(`${width}x${height}, invitation`);
      await p.route('**/api/rooms/find', route => route.abort());
      await p.reload();
      await p.waitForFunction(() => document.querySelector('#roomMessage').textContent.includes('procurar'));
      await fits(`${width}x${height}, no connection`);
      await p.unroute('**/api/rooms/find');
    }
  } finally { await t.close(); }
});

// Open rooms (docs/PUBLIC.md): with friends or with everybody, the new room begins where was chosen.
const openRooms = [
  { key: 'k1', name: 'Spring dos Beija-flores', players: 1, places: 4, place: 'summer' },
  { key: 'k2', name: 'Spring do Lago Azul', players: 4, places: 4, place: 'spring' }, // the longest tag
  { key: 'k3', name: 'Spring das Cerejeiras', players: 2, places: 4 },
];

test('open rooms: both ways of making a room take the season, and both buttons say it', async () => {
  for (const [button, label, place] of [['#play', 'Jogar com amigos', 'summer'], ['#playOpen', 'Jogar com todos', 'summer'], ['#playOpen', 'Jogar com todos', 'spring']]) {
    const t = await setup({ publicMode: true, openRooms: [] });
    try {
      const p = t.page, title = place === 'summer' ? 'Nível 2 · Verão' : 'Nível 1 · Primavera';
      if (place === 'summer') await p.getByRole('radio', { name: 'Nível 2 · Verão, Médio' }).click();
      assert.equal((await p.locator(button).textContent()).trim(), label);
      for (const id of ['#play', '#playOpen']) assert.equal(await p.locator(id).getAttribute('data-place-label'), title);
      await p.locator(button).click();
      await p.waitForFunction(() => localStorage.getItem('room'));
      const body = JSON.parse(t.httpLog.find(x => x.url === '/api/rooms').body);
      assert.equal(body.place, place === 'summer' ? 'summer' : undefined);
      assert.match(body.id, /^[a-f0-9]{32}$/);
    } finally { await t.close(); }
  }
});

test('open rooms: the list shows each season, and the screen with the choice fits small phones', async () => {
  const t = await setup({ publicMode: true, openRooms });
  try {
    const p = t.page, root = new URL('/', p.url()).href;
    await p.waitForSelector('.open-room-row');
    const tags = await p.locator('.open-room-row').evaluateAll(rows => rows.map(r => r.querySelector('.place-tag')?.textContent ?? null));
    assert.deepEqual(tags, ['Nível 2 · Verão', 'Nível 1 · Primavera', null]);
    assert.equal(await p.getByRole('button', { name: 'Entrar em Spring dos Beija-flores, 1 de 4, Nível 2 · Verão' }).count(), 1);
    assert.equal(await p.getByRole('button', { name: 'Spring do Lago Azul, cheia, Nível 1 · Primavera' }).isDisabled(), true);
    assert.equal(await p.getByRole('button', { name: 'Entrar em Spring das Cerejeiras, 2 de 4', exact: true }).count(), 1);
    await t.page.evaluate(() => localStorage.setItem('kept', '1'));
    for (const [width, height] of [[320, 480], [320, 568], [320, 640], [375, 553], [375, 667], [390, 844], [568, 320], [667, 375]]) {
      await p.setViewportSize({ width, height });
      await p.goto(root);
      await p.waitForSelector('.open-room-row');
      await p.getByRole('radio', { name: 'Nível 2 · Verão, Médio' }).click();
      const bad = await p.evaluate(() => {
        const start = document.querySelector('#start'), out = [];
        if (start.scrollWidth > start.clientWidth) out.push('scrolls sideways');
        for (const e of document.querySelectorAll('.open-room-row, #publicSeasonChoice, #play, #playOpen, #playOpenHint')) {
          const b = e.getBoundingClientRect();
          if (e !== document.querySelector('.open-room-row') && e.matches('.open-room-row')) continue; // the list scrolls
          if (b.top < 0 || b.bottom > innerHeight) out.push(`out of sight: ${e.id || e.className} ${Math.round(b.bottom)}`);
        }
        for (const e of document.querySelectorAll('.open-room-under')) if (e.getBoundingClientRect().height > 24) out.push(`two lines: ${e.textContent}`);
        for (const e of document.querySelectorAll('.season, .open-room-row')) if (e.getBoundingClientRect().height < 44) out.push(`small: ${e.textContent}`);
        for (const e of document.querySelectorAll('.season-words')) {
          const b = e.getBoundingClientRect(), c = e.parentElement.getBoundingClientRect();
          if (b.left < c.left + 2 || b.right > c.right - 2) out.push(`out of its card: ${e.textContent}`);
        }
        for (const e of document.querySelectorAll('.open-room-row .place-tag, .open-room-enter')) {
          const b = e.getBoundingClientRect(), c = e.closest('.open-room-row').getBoundingClientRect();
          if (b.left < c.left || b.right > c.right) out.push(`out of its row: ${e.textContent}`);
        }
        return out;
      });
      assert.deepEqual(bad, [], `${width}x${height}`);
      await p.screenshot({ path: `tests/out/public-open-${width}x${height}.png` });
    }
  } finally { await t.close(); }
});
