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
const pay = (c, amount, pids = [me(c)]) => c.snap([{ e: 'shells', x: 0, z: 0, pids, amount }]);
const label = (c, id) => c.page.locator(`[data-id=${id}]`).getAttribute('aria-label');
const wears = (c) => c.messages.filter((m) => m.t === 'wear');
const reload = async (c) => { await c.page.reload(); await c.page.waitForFunction(() => !document.querySelector('#play').disabled); };

test('shells come in, a hat is tried on, bought and worn; others hear only of what is worn', () => withClient(async (c) => {
  await c.join();
  assert.deepEqual(c.messages.find((m) => m.t === 'join').look, { hat: 'orange', shirt: null, shoes: null });
  await pay(c, 50); await pay(c, 60, ['somebody']); await pay(c, 110);
  await until(async () => (await closet(c))?.shells === 160, 'only my own shells');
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
  assert.equal(await c.page.locator('#closetAction').textContent(), 'Termine uma Spring para ganhar');
  assert.equal(await c.page.locator('#closetAction').isDisabled(), true);
  await c.page.locator('[data-id=cap]').click();
  assert.equal(await c.page.locator('#closetAction').textContent(), 'Comprar por 150');
  await wait(200);
  assert.deepEqual(wears(c), [], 'trying on is private');
  await c.page.locator('#closetAction').click();
  await until(() => wears(c).length === 1, 'told the server');
  assert.deepEqual(wears(c)[0].look, { hat: 'cap', shirt: null, shoes: null });
  assert.deepEqual(await closet(c), { shells: 10, owned: ['cap'], look: { hat: 'cap', shirt: null, shoes: null } });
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
  c.snap([{ e: 'done', x: 0, z: 1.8 }]);
  await wait(200);
  assert.deepEqual((await closet(c)).owned, ['beach']);
  await c.page.evaluate(() => { localStorage.removeItem('closet'); localStorage.setItem('celebrated:abc', '1'); });
  await reload(c);
  assert.deepEqual((await closet(c)).owned, ['beach']);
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
  assert.deepEqual(await closet(c), { shells: 50, owned: ['cap'], look: { hat: 'cap', shirt: null, shoes: null } });
  await c.page.locator('#play').click();
  await until(() => c.messages.filter((m) => m.t === 'join').length === 2);
  const after = c.messages.findLast((m) => m.t === 'join');
  assert.deepEqual([after.id, after.name, after.color, after.look], [before.id, before.name, before.color, { hat: 'cap', shirt: null, shoes: null }]);
  await reload(c);
  assert.equal((await closet(c)).shells, 50, 'not added a second time');
}, { publicMode: true }));

test('a copy that cannot be read just now is never written over, and is joined with what was earned meanwhile', () => withClient(async (c) => {
  const copy = Buffer.from(JSON.stringify({ id: 'f'.repeat(32), s: 1500, o: ['frog', 'beach'], l: { hat: 'frog' }, r: [] })).toString('base64url');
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
  assert.deepEqual([data.s, data.o], [1610, ['frog', 'beach']]);
}));

test('on small and sideways screens every item can be reached and the capybara stays in view', () => withClient(async (c) => {
  await c.join();
  for (const [width, height] of [[320, 568], [375, 667], [667, 375], [844, 390]]) {
    await c.page.setViewportSize({ width, height });
    await c.page.locator('#closet').click();
    for (const slot of ['hat', 'shirt', 'shoes']) {
      await c.page.locator(`[data-slot=${slot}]`).click();
      const last = c.page.locator('.cloth:visible').last();
      await last.click();
      const box = await c.page.locator('#closetSheet .sheet').boundingBox(), card = await last.boundingBox(), foot = await c.page.locator('.closet-foot').boundingBox();
      assert.ok(card.y + card.height <= foot.y + 1 && foot.y + foot.height <= height, `${width} ${slot}`);
      assert.ok(width > height ? box.x > width * 0.35 : box.y > height * 0.3, `${width}: room for the capybara`);
      if (await c.page.locator('#closetAction').isVisible()) { const b = await c.page.locator('#closetAction').boundingBox(); assert.ok(b.x >= box.x && b.x + b.width <= width && b.height >= 44, `${width} button`); }
      else await last.click();
    }
    await c.page.locator('#closetClose').click();
  }
}));
