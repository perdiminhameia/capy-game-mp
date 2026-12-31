// The wardrobe in the browser: earning, trying on, buying, wearing, and getting everything back when the browser forgot it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './ui-helpers.js';

async function withClient(fn, options) {
  const c = await setup(options);
  try { await fn(c); assert.deepEqual(c.errors, []); } finally { await c.close(); }
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check, what = 'condition', limit = 8000) {
  const end = Date.now() + limit;
  while (!(await check())) { if (Date.now() > end) assert.fail(`never happened: ${what}`); await wait(25); }
}
const closet = (c) => c.page.evaluate(() => JSON.parse(localStorage.getItem('closet')));
const me = (c) => c.messages.findLast((m) => m.t === 'join').id;
let number = 0;
const pay = (c, amount, open = 1) => { c.owed = [...c.owed, { n: `run-${++number}`, amount, open }]; c.snap(); };
const money = ({ shells, owned, look }) => ({ shells, owned, look });
const label = (c, id) => c.page.locator(`[data-id=${id}]`).getAttribute('aria-label');
const wears = (c) => c.messages.filter((m) => m.t === 'wear');
const reload = async (c) => { await c.page.reload(); await c.page.waitForFunction(() => !document.querySelector('#play').disabled); };

test('shells come in, a hat is tried on, bought and worn; others hear only of what is worn', () => withClient(async (c) => {
  await c.join();
  assert.deepEqual(c.messages.find((m) => m.t === 'join').look, { hat: 'orange', shirt: null, shoes: null });
  c.hearsGot = false;
  pay(c, 50); for (let i = 0; i < 5; i++) c.snap();
  await until(() => c.messages.filter((m) => m.t === 'got').length >= 3, 'says so until the server hears it');
  assert.equal((await closet(c)).shells, 50, 'once');
  await c.page.evaluate(() => { const other = JSON.parse(localStorage.getItem('closet')); other.shells = 0; localStorage.setItem('closet', JSON.stringify(other)); }); // spent in another tab
  c.hearsGot = true; c.state.players.other = { ...c.state.players[me(c)], id: 'other', pay: [{ n: 'his', amount: 500, open: 1 }] };
  pay(c, 50); pay(c, 110);
  await until(async () => (await closet(c))?.shells === 160 && !c.owed.length, 'only my own shells, on top of what the other tab left');
  delete c.state.players.other;
  await until(async () => (await c.page.locator('#shellsPop').textContent()).includes('+110 conchinhas'));
  assert.equal(await c.page.locator('#shells').textContent(), '160');
  c.state.players[me(c)].jobs = 2; c.snap();
  await until(async () => (await c.page.locator('#paws .on').count()) === 2, 'paws');

  await c.page.locator('#closet').click();
  assert.equal(await label(c, 'cap'), 'Boné virado: 150 conchinhas');
  await c.page.locator('[data-id=frog]').click();
  assert.equal(await c.page.locator('#closetAction').textContent(), 'Faltam 240 conchinhas');
  assert.equal(await c.page.locator('#closetAction').isDisabled(), true);
  await c.page.locator('[data-id=beach]').click();
  assert.equal(await c.page.locator('#closetAction').textContent(), 'Terminem a Primavera para ganhar');
  assert.equal(await c.page.locator('#closetAction').isDisabled(), true);
  await c.page.locator('[data-id=pizza]').click();
  assert.equal(await c.page.locator('#closetAction').textContent(), 'Terminem o Outono para ganhar');
  assert.ok((await c.page.locator('[data-id=pizza]').textContent()).includes('Prêmio'));
  await c.page.screenshot({ path: 'tests/out/pizza-wardrobe.png' });
  await c.page.locator('[data-id=cap]').click();
  assert.equal(await c.page.locator('#closetAction').textContent(), 'Comprar por 150');
  await wait(200);
  assert.deepEqual(wears(c), [], 'trying on is private');
  await c.page.locator('#closetAction').click();
  await until(() => wears(c).length === 1, 'told the server');
  assert.deepEqual(wears(c)[0].look, { hat: 'cap', shirt: null, shoes: null });
  assert.deepEqual(money(await closet(c)), { shells: 10, owned: ['cap'], look: { hat: 'cap', shirt: null, shoes: null } });
  assert.equal(await c.page.locator('#closetAction').isHidden(), true, 'a second tap buys nothing');
  await c.page.locator('[data-slot=shirt]').click();
  await c.page.locator('[data-id=striped]').click();
  await until(() => wears(c).length === 2);
  await c.page.locator('[data-slot=hat]').click();
  await c.page.locator('[data-id=cap]').click(); // takes it off
  await until(() => wears(c).length === 3);
  assert.deepEqual(wears(c)[2].look, { hat: null, shirt: 'striped', shoes: null });
  await c.page.locator('#closetClose').click();
  assert.equal(await c.page.locator('#closetSheet').isHidden(), true);

  c.socket.close(); // the next connection says it again
  await until(() => c.messages.filter((m) => m.t === 'join').length === 2, 'back');
  assert.deepEqual(c.messages.findLast((m) => m.t === 'join').look, { hat: null, shirt: 'striped', shoes: null });
}));

test('finishing a spring gives the beach hat, once and for good; so does an ending seen before there were clothes', () => withClient(async (c) => {
  await c.join();
  c.snap([{ e: 'done', x: 0, z: 1.8 }]);
  await until(async () => (await closet(c))?.owned.includes('beach'), 'the prize');
  await until(() => c.page.locator('#celebration .prize').isVisible());
  c.snap([{ e: 'done', x: 0, z: 1.8 }]);
  await wait(200);
  assert.deepEqual((await closet(c)).owned, ['beach']);
  await c.page.evaluate(() => { localStorage.removeItem('closet'); localStorage.setItem('celebrated:abc', '1'); });
  await reload(c);
  assert.deepEqual((await closet(c)).owned, ['beach']);
}));

test('who helped and was away at the end finds the hat; a visitor of a finished spring does not', () => withClient(async (c) => {
  await c.join();
  c.state.done = true; pay(c, 20, 0);
  await until(async () => (await closet(c))?.shells === 20);
  assert.deepEqual((await closet(c)).owned, [], 'a payment after the ending is no help with it');
  c.state.done = false; pay(c, 50);
  await until(async () => (await closet(c)).shells === 70);
  await until(() => c.kept && JSON.parse(Buffer.from(c.kept, 'base64url')).h.includes('first'), 'also in the safety copy');
  assert.deepEqual((await closet(c)).owned, []);
  c.state.done = true; c.snap();
  await until(async () => (await closet(c)).owned.includes('beach'), 'the prize');
  await until(async () => (await c.page.locator('#toast').textContent()).includes('Chapéu de praia'));
}));

test('a stalled answer to the safety copy delays the start only a little, and a tap meanwhile counts', () => withClient(async (c) => {
  for (const how of ['silent', 'halfway']) {
    c.keepHangs = how;
    await c.page.evaluate(() => { localStorage.clear(); localStorage.setItem('name', 'Ana'); });
    const joins = c.messages.filter((m) => m.t === 'join').length;
    await c.page.goto(c.page.url(), { waitUntil: 'commit' });
    await until(async () => (await c.page.locator('.color').count()) === 6, 'colours to choose from at once', 2000);
    await c.page.locator('#play').click();
    assert.equal(c.messages.filter((m) => m.t === 'join').length, joins, 'still waiting');
    await until(() => c.messages.filter((m) => m.t === 'join').length === joins + 1, how, 5000);
  }
}));

test('what changed just before the page is hidden is copied at once', () => withClient(async (c) => {
  await c.join(); await until(() => c.keepSaves > 0);
  const before = c.keepSaves, at = Date.now();
  pay(c, 50); await until(async () => (await closet(c))?.shells === 50);
  await c.page.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await until(() => c.keepSaves > before);
  assert.ok(Date.now() - at < 900, 'without the usual wait');
  assert.equal(JSON.parse(Buffer.from(c.kept, 'base64url')).s, 50);
}));

test('nonsense in the storage leaves a working wardrobe without what was never bought', () => withClient(async (c) => {
  for (const odd of ['{', '[]', '{"shells":"9","owned":"crown","look":7}', '{"shells":-5,"owned":["crown2","orange",null],"look":{"hat":"crown","shoes":"socks"}}']) {
    await c.page.evaluate((text) => localStorage.setItem('closet', text), odd);
    await reload(c); await c.join();
    assert.equal(await c.page.locator('#shells').textContent(), '0', odd);
    const { look } = c.messages.findLast((m) => m.t === 'join');
    assert.ok(look.hat === 'orange' || look.hat === null, odd);
  }
}));

test('what the browser forgot comes back: who, shells, clothes and rooms', () => withClient(async (c) => {
  const room = { id: 'abcdefghijklmnop', name: 'Spring da Lua Cheia', players: 0, places: 4 };
  c.setRooms([room]);
  await c.page.goto(new URL(`/?room=${room.id}`, c.page.url()).href);
  await c.page.waitForFunction(() => document.querySelector('#play').textContent.includes('Lua'));
  await c.page.locator('#play').click();
  await until(() => c.messages.some((m) => m.t === 'join'));
  await c.page.waitForFunction(() => localStorage.getItem('room'));
  const before = c.messages.find((m) => m.t === 'join');
  pay(c, 200);
  await until(async () => (await closet(c))?.shells === 200);
  await c.page.locator('#closet').click(); await c.page.locator('[data-id=cap]').click(); await c.page.locator('#closetAction').click();
  await until(() => c.kept && JSON.parse(Buffer.from(c.kept, 'base64url')).o.includes('cap'), 'copied');
  assert.ok(c.kept.length < 900);

  await c.page.evaluate(() => localStorage.clear());
  await c.page.goto(new URL('/', c.page.url()).href);
  await c.page.waitForFunction(() => document.querySelector('#play').textContent.includes('Lua'));
  assert.deepEqual(money(await closet(c)), { shells: 50, owned: ['cap'], look: { hat: 'cap', shirt: null, shoes: null } });
  await c.page.locator('#play').click();
  await until(() => c.messages.filter((m) => m.t === 'join').length === 2);
  const after = c.messages.findLast((m) => m.t === 'join');
  assert.deepEqual([after.id, after.name, after.color, after.look], [before.id, before.name, before.color, { hat: 'cap', shirt: null, shoes: null }]);
  await reload(c);
  assert.equal((await closet(c)).shells, 50, 'not added a second time');
}, { publicMode: true }));

test('a copy that cannot be read just now is never written over, and is joined with what was earned meanwhile', () => withClient(async (c) => {
  const copy = Buffer.from(JSON.stringify({ id: 'f'.repeat(32), n: 'Riky', c: 'sky', s: 1500, o: ['frog', 'beach'], l: { hat: 'frog' }, r: [] })).toString('base64url');
  c.kept = copy; c.keepFails = true;
  await c.page.evaluate(() => localStorage.clear());
  await reload(c); await c.join();
  pay(c, 50);
  await until(async () => (await closet(c))?.shells === 50);
  await wait(1500);
  assert.equal(c.kept, copy); assert.equal(await c.page.evaluate(() => localStorage.getItem('kept')), null);
  c.keepFails = false;
  pay(c, 60);
  await until(async () => (await closet(c)).shells === 1610, 'both together');
  await until(async () => (await c.page.locator('#shells').textContent()) === '1.610', 'and shown');
  await until(() => c.kept !== copy);
  const data = JSON.parse(Buffer.from(c.kept, 'base64url'));
  assert.deepEqual([data.s, data.o, data.l.hat, data.id, data.n, data.c], [1610, ['frog', 'beach'], 'frog', 'f'.repeat(32), 'Riky', 'sky'], 'nobody becomes somebody else');
  await until(() => wears(c).at(-1)?.look.hat === 'frog', 'dressed again');
}));

test('the capybara is shown in the middle of what the sheet leaves free, on phones and tablets', () => withClient(async (c) => {
  await c.join();
  const { Wardrobe } = { Wardrobe: (page) => page.evaluate(async () => { const { Wardrobe } = await import('/wardrobe.js'); return Object.getOwnPropertyDescriptor(Wardrobe.prototype, 'free').get.call(null); }) };
  for (const [width, height] of [[375, 667], [768, 1024], [820, 1180], [844, 390]]) {
    await c.page.setViewportSize({ width, height });
    await c.page.locator('#closet').click();
    const free = await Wardrobe(c.page), sheet = await c.page.locator('.closet-sheet').boundingBox();
    if (width < height) { assert.equal(free.x, width / 2, `${width}`); assert.ok(free.y + free.h / 2 <= sheet.y + 1 && free.h > 150, `${width}`); }
    else assert.ok(Math.abs(free.x - sheet.x / 2) < 1 && free.w <= sheet.x + 1, `${width}`);
    await c.page.locator('#closetClose').click();
  }
}));

test('a copy found late, still on the start screen, also brings back name, colour and rooms', () => withClient(async (c) => {
  const room = { id: 'abcdefghijklmnop', name: 'Spring da Lua Cheia', players: 0, places: 4 }, other = { ...room, id: 'abcdefghijklmn12', name: 'Spring da Brisa' };
  c.setRooms([room, other]);
  const copy = (name, color) => Buffer.from(JSON.stringify({ id: 'f'.repeat(32), n: name, c: color, s: 70, o: [], l: { hat: 'towel' }, h: [other.id], r: [other.id] })).toString('base64url');
  for (const choosing of [false, true]) {
    c.kept = copy('Caju', 'sky'); c.keepFails = true;
    await c.page.evaluate(() => localStorage.clear());
    await c.page.goto(new URL(`/?room=${room.id}`, c.page.url()).href);
    await c.page.waitForFunction(() => document.querySelector('#play').textContent.includes('Lua'));
    if (choosing) { await c.page.locator('[aria-label="menta"]').click(); await c.page.locator('#anotherName').click(); }
    const shown = await c.page.locator('#madeUpName').textContent();
    c.keepFails = false;
    await c.page.evaluate(async () => (await import('/keep.js')).keepSafe());
    await until(() => c.page.evaluate(() => localStorage.getItem('kept') === '1'), 'found');
    await until(async () => (await c.page.locator('.public-room-row').count()) === 1, 'its room');
    if (!choosing) assert.equal(await c.page.locator('#madeUpName').textContent(), 'Caju');
    const before = c.messages.filter((m) => m.t === 'join').length;
    await c.page.locator('#play').click();
    await until(() => c.messages.filter((m) => m.t === 'join').length > before);
    const join = c.messages.findLast((m) => m.t === 'join');
    assert.deepEqual([join.id, join.name, join.color, join.look.hat, join.room], ['f'.repeat(32), choosing ? shown : 'Caju', choosing ? 'mint' : 'sky', 'towel', room.id]);
    assert.deepEqual((await closet(c)).helped, [other.id]);
  }
}, { publicMode: true }));

test('on small and sideways screens every item can be reached and the capybara stays in view', () => withClient(async (c) => {
  await c.join();
  for (const [width, height] of [[320, 568], [375, 667], [667, 375], [844, 390], [768, 1024], [820, 1180]]) {
    await c.page.setViewportSize({ width, height });
    await c.page.locator('#closet').click();
    for (const slot of ['hat', 'shirt', 'shoes']) {
      await c.page.locator(`[data-slot=${slot}]`).click();
      const last = c.page.locator('.cloth:visible').last();
      await last.click();
      const box = await c.page.locator('#closetSheet .sheet').boundingBox(), card = await last.boundingBox(), foot = await c.page.locator('.closet-foot').boundingBox();
      assert.ok(card.y + card.height <= foot.y + 1 && foot.y + foot.height <= height, `${width} ${slot}`);
      assert.ok(width > height ? box.x > width * 0.35 : box.y > height * 0.3, `${width}: room for the capybara`);
      assert.equal(await c.page.locator('body').evaluate((b) => b.classList.contains('trying')), true);
      if (await c.page.locator('#closetAction').isVisible()) { const b = await c.page.locator('#closetAction').boundingBox(); assert.ok(b.x >= box.x && b.x + b.width <= width && b.height >= 44, `${width} button`); }
      else await last.click();
    }
    await c.page.locator('#closetClose').click();
  }
}));
