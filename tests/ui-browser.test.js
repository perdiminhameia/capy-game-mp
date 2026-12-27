import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, pointer } from './ui-helpers.js';
import { PROTOCOL, STATIONS } from '../shared/config.js';

async function withClient(fn) {
  const client = await setup();
  try { await fn(client); assert.deepEqual(client.errors, []); }
  finally { await client.close(); }
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
// Slow machines need longer: wait for the outcome, not for a time.
async function until(check, what = check, limit = 8000) {
  const end = Date.now() + limit;
  while (!(await check())) {
    if (Date.now() > end) assert.fail(`never happened: ${what}`);
    await wait(25);
  }
}
const text = (c, id) => c.page.locator(id).textContent();

test('typing and join content', () => withClient(async c => {
  await c.page.locator('#name').pressSequentially('Asda Wes');
  assert.equal(await c.page.locator('#name').inputValue(), 'Asda Wes');
  await c.page.locator('[aria-label="rosa"]').click();
  await c.page.locator('#join button[type=submit]').click();
  await until(() => c.messages.some(m => m.t === 'join'));
  const join = c.messages.find(m => m.t === 'join');
  assert.equal(join.name, 'Asda Wes');
  assert.equal(join.color, 'rose');
  assert.equal(join.v, PROTOCOL);
  assert.match(join.id, /^[a-f0-9]{32}$/);
}));

test('joystick moves up and stops on release', () => withClient(async c => {
  await c.join();
  await pointer(c.page, 'pointerdown', 180, 350);
  await pointer(c.page, 'pointermove', 180, 300);
  await until(() => c.messages.some(m => m.t === 'move' && m.moving && m.z < -4));
  await pointer(c.page, 'pointerup', 180, 300);
  await until(() => c.messages.filter(m => m.t === 'move').at(-1).moving === false);
  const moves = c.messages.filter(m => m.t === 'move');
  assert.ok(moves.some(m => m.moving && m.z < -4));
  assert.equal(moves.at(-1).moving, false);
}));

test('pointercancel stops movement and a second touch does not interrupt', () => withClient(async c => {
  await c.join();
  await pointer(c.page, 'pointerdown', 180, 350);
  await pointer(c.page, 'pointermove', 230, 350);
  await pointer(c.page, 'pointerdown', 320, 620, 2, '#emote');
  await pointer(c.page, 'pointerup', 320, 620, 2, '#emote');
  await until(() => c.messages.some(m => m.t === 'move' && m.moving && m.x > 0));
  await pointer(c.page, 'pointercancel', 230, 350);
  await until(() => c.messages.filter(m => m.t === 'move').at(-1).moving === false);
  assert.equal(c.messages.filter(m => m.t === 'move').at(-1).moving, false);
}));

// Puts the local player somewhere, as if they had walked there.
function placeMe(c, at) {
  const me = Object.values(c.state.players)[0];
  Object.assign(me, at);
  c.socket.send(JSON.stringify({ t: 'welcome', v: PROTOCOL, you: me.id, S: c.state, away: 0 }));
  return me;
}
const besideCompost = { x: STATIONS.compost.x + 1.6, z: STATIONS.compost.z - 0.4 };

test('the compost basket offers to throw things away only next to it, and only the tap does it', () => withClient(async c => {
  await c.join();
  await wait(200);
  assert.equal(await c.page.locator('#toss').isHidden(), true, 'far away');
  const me = placeMe(c, besideCompost);
  await until(() => c.page.locator('#toss').isVisible());
  assert.equal(await text(c, '#toss'), 'Jogar fora 2 itens');
  await wait(1200);
  assert.equal(c.messages.filter(m => m.t === 'drop').length, 0, 'standing there does nothing');
  const box = await c.page.locator('#toss').boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 375 && box.y >= 0 && box.y + box.height <= 667 && box.height >= 44, JSON.stringify(box));
  await c.page.locator('#toss').click();
  await until(() => c.messages.some(m => m.t === 'drop'));
  assert.equal(c.messages.filter(m => m.t === 'drop').length, 1);
  me.carry = ['juice'];
  c.snap([{ e: 'toss', pid: me.id, items: ['juice'], x: me.x, z: me.z }]);
  await until(async () => (await text(c, '#toss')) === 'Jogar fora 1 item');
  me.carry = [];
  c.snap();
  await until(() => c.page.locator('#toss').isHidden());
}));

test('the throw away button and the hint fit every phone, also sideways', () => withClient(async c => {
  await c.join();
  const me = placeMe(c, besideCompost), box = async id => c.page.locator(id).boundingBox();
  for (const [width, height] of [[320, 568], [390, 844], [568, 320], [667, 375], [844, 390]]) {
    await c.page.setViewportSize({ width, height });
    c.snap();
    await wait(700);
    const b = await box('#toss'), chip = await box('#carry'), actions = await box('.actions'), at = `${width}x${height} ${JSON.stringify(b)}`;
    assert.ok(b.x >= 0 && b.x + b.width <= width && b.y + b.height <= height, at);
    // sideways it stays in the bottom row; tests/world.test.js checks that nobody stands that low
    if (width > height) assert.ok(b.y >= height - 68 && b.x > chip.x + chip.width && b.x + b.width < actions.x, at);
    else assert.ok(b.y + b.height <= actions.y, at);
  }
  await c.page.setViewportSize({ width: 320, height: 568 });
  me.carry = ['juice', 'juice', 'juice', 'juice'];
  placeMe(c, { x: 0, z: -4 });
  await until(async () => /composteira/.test(await text(c, '#guideText')), 'hint', 12000);
  const g = await box('#guide');
  assert.ok(g.x >= 0 && g.x + g.width <= 320, JSON.stringify(g));
}));

test('full hands nobody wants point to the compost basket, but not at once and not while somebody wants them', () => withClient(async c => {
  await c.join();
  const me = Object.values(c.state.players)[0], hint = async () => /composteira/.test(await text(c, '#guideText'));
  me.carry = ['juice', 'juice', 'juice', 'juice'];
  const flow = setInterval(() => c.snap(), 80);
  try {
    c.state.guests[0].want.item = 'juice';
    await wait(6500);
    assert.equal(await hint(), false, 'a guest wants juice');
    c.state.guests[0].want.item = 'orange';
    await wait(2000);
    assert.equal(await hint(), false, 'too early');
    await until(hint);
    assert.equal(await c.page.locator('#guide').isVisible(), true);
    assert.equal(await c.page.locator('#guideArrow').isVisible(), true);
    me.carry = [];
    await until(async () => !(await hint()));
  } finally { clearInterval(flow); }
}));

test('buy and emote send protocol messages', () => withClient(async c => {
  await c.join();
  await c.page.locator('#upgrades').click();
  await c.page.locator('.buy').first().click();
  await c.page.locator('#close').click();
  await c.page.locator('#emote').click();
  await c.page.locator('#emotes [aria-label=Coração]').click();
  await until(() => c.messages.some(m => m.t === 'emote'));
  assert.ok(c.messages.some(m => m.t === 'buy' && m.id === 'shoes'));
  assert.ok(c.messages.some(m => m.t === 'emote' && m.k === 'heart'));
}));

test('reconnect rejoins with the same id', () => withClient(async c => {
  await c.join();
  const id = c.messages.find(m => m.t === 'join').id;
  c.socket.close();
  await until(() => c.messages.filter(m => m.t === 'join').length >= 2);
  const joins = c.messages.filter(m => m.t === 'join');
  assert.ok(joins.length >= 2);
  assert.equal(joins.at(-1).id, id);
}));

test('mute survives reload', () => withClient(async c => {
  await c.join();
  await c.page.locator('#mute').click();
  assert.equal(await c.page.evaluate(() => localStorage.getItem('muted')), '1');
  await c.page.reload();
  await c.page.locator('#join button[type=submit]').click();
  assert.equal(await c.page.evaluate(() => localStorage.getItem('muted')), '1');
  assert.ok((await c.page.locator('#mute').innerHTML()).includes('M16 9l5 6'));
}));

test('other player name is text, not markup', () => withClient(async c => {
  await c.join();
  c.state.players.other = { ...Object.values(c.state.players)[0], id: 'other', name: '<img src=x onerror=alert(1)>', x: 1000 };
  c.snap();
  await until(async () => (await text(c, '#names')).includes('<img'));
  assert.equal(await c.page.locator('#names img').count(), 0);
  assert.match(await c.page.locator('#names').textContent(), /<img src=x onerror=alert\(1\)>/);
}));

test('each event list is delivered to World.events exactly once', () => withClient(async c => {
  await c.page.evaluate(async () => {
    const { World } = await import('/world.js');
    const original = World.prototype.events;
    window.eventCalls = [];
    World.prototype.events = function (list, view) { window.eventCalls.push(list); return original.call(this, list, view); };
  });
  await c.join();
  c.snap([{ e: 'pick', item: 'orange' }]);
  c.snap([{ e: 'collect', amount: 3 }]);
  await until(() => c.page.evaluate(() => window.eventCalls.flat().length >= 2));
  await wait(150);
  assert.deepEqual(await c.page.evaluate(() => window.eventCalls.flat().map(e => e.e)), ['pick', 'collect']);
}));

test('standing player resolves when a building appears and sends position', () => withClient(async c => {
  await c.join();
  const player = Object.values(c.state.players)[0];
  player.x = 0;
  player.z = -7;
  // Rejoin positions the predicted player at the server position.
  c.socket.close();
  await until(() => c.messages.filter(m => m.t === 'join').length >= 2);
  await wait(100);
  const me = Object.values(c.state.players)[0];
  // Move the client there using the welcome, then unlock a solid on top of it.
  me.x = 0; me.z = -7;
  c.socket.send(JSON.stringify({ t: 'welcome', v: PROTOCOL, you: me.id, S: c.state, away: 0 }));
  await wait(100);
  c.state.unlocked.eggs = true;
  c.snap();
  await until(() => c.messages.some(m => m.t === 'move'));
  const pushed = c.messages.filter(m => m.t === 'move').at(-1);
  assert.ok(pushed);
  assert.ok(Math.hypot(pushed.x, pushed.z + 7) >= 1.14);
  assert.equal(pushed.moving, false);
}));

test('visibility probes an open dead socket promptly and rejoins', () => withClient(async c => {
  await c.join();
  c.respondToPing = false;
  await c.page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await until(() => c.messages.some(m => m.t === 'ping'));
  await until(() => c.messages.filter(m => m.t === 'join').length >= 2);
}));

test('guide advances on serve and collect events, not dropped items or existing wallet', () => withClient(async c => {
  await c.join();
  await pointer(c.page, 'pointerdown', 180, 350);
  await pointer(c.page, 'pointermove', 180, 300);
  await until(async () => /Leve/.test(await text(c, '#guideText')));
  await pointer(c.page, 'pointerup', 180, 300);
  Object.values(c.state.players)[0].carry = [];
  c.snap();
  await wait(150);
  assert.match(await c.page.locator('#guideText').textContent(), /Leve/);
  c.snap([{ e: 'serve' }]);
  await until(async () => /moedas/.test(await text(c, '#guideText')));
  c.snap([{ e: 'collect' }]);
  await until(async () => /quadrado/.test(await text(c, '#guideText')));
  c.state.unlocked.tree2 = true;
  c.state.wallet = 0; // nothing to buy, so nothing else to point at
  c.snap();
  await until(() => c.page.locator('#guide').isHidden());
}));

test('celebration is shown only for a done event and only once', () => withClient(async c => {
  await c.join();
  c.state.done = true;
  c.snap();
  await wait(100);
  assert.equal(await c.page.locator('#celebration').isHidden(), true);
  c.snap([{ e: 'done' }]);
  await until(() => c.page.locator('#celebration').isVisible());
  await c.page.locator('#keep').click();
  c.snap([{ e: 'done' }]);
  await wait(100);
  assert.equal(await c.page.locator('#celebration').isHidden(), true);
}));

test('a stopped player agrees with the server in the end', () => withClient(async c => {
  await c.join();
  const me = Object.values(c.state.players)[0];
  await pointer(c.page, 'pointerdown', 180, 350);
  await pointer(c.page, 'pointermove', 230, 350);
  await wait(200);
  await pointer(c.page, 'pointerup', 230, 350);
  await wait(100);
  // The server insists on another place, whatever the client says.
  const insist = setInterval(() => { me.x = 0.4; me.z = -4; c.snap(); }, 80);
  await wait(2500);
  clearInterval(insist);
  const last = c.messages.filter(m => m.t === 'move').length;
  await c.page.evaluate(() => 0);
  await wait(400);
  assert.equal(c.messages.filter(m => m.t === 'move').length, last, 'stops repeating itself');
}));

test('a tab whose player joined elsewhere stops instead of reclaiming the seat', () => withClient(async c => {
  await c.join();
  c.socket.close(1000, 'replaced');
  await wait(900);
  assert.equal(c.messages.filter(m => m.t === 'join').length, 1);
  assert.match(await c.page.locator('#errorTitle').textContent(), /outra aba/);
}));

test('Melhorias says so in words, turns orange only while something is affordable, and is pointed out once', () => withClient(async c => {
  await c.page.evaluate(() => localStorage.setItem('guideDone', '1'));
  await c.page.reload();
  await c.join();
  const ready = () => c.page.locator('#upgrades').evaluate((e) => e.classList.contains('ready')), hint = async () => /melhoria/.test(await text(c, '#guideText')) && c.page.locator('#guide').isVisible();
  const put = (change) => { Object.assign(c.state, change); c.snap(); };
  assert.equal((await text(c, '#upgrades')).trim(), 'Melhorias');
  put({ wallet: 39 });
  await until(async () => !(await ready()), 'cream when nothing is affordable');
  assert.equal(await hint(), false);
  put({ wallet: 40 });
  await until(ready, 'orange with enough for the cheapest');
  await until(hint, 'pointed out');
  for (const [width, height] of [[320, 568], [667, 375]]) {
    await c.page.setViewportSize({ width, height });
    await wait(150);
    const button = await c.page.locator('#upgrades').boundingBox(), arrow = await c.page.locator('#guideArrow').boundingBox(), chip = await c.page.locator('#carry').boundingBox();
    assert.ok(button.x + button.width <= width && button.height >= 44 && chip.x + chip.width < button.x - 58, JSON.stringify([button, chip]));
    assert.ok(arrow.y < button.y && Math.abs(arrow.x + arrow.width / 2 - button.x - button.width / 2) < 4, JSON.stringify([button, arrow]));
  }
  await c.page.locator('#upgrades').click();
  await c.page.locator('#close').click();
  await until(async () => !(await hint()), 'over once opened');
  await c.page.reload();
  await c.join();
  put({ wallet: 1000 });
  await until(ready);
  await wait(200);
  assert.equal(await hint(), false, 'never again on this phone');
  put({ wallet: 999999, upgrades: { shoes: 5, basket: 5, soil: 4, machines: 4, service: 4, helpers: 4 } });
  await until(async () => !(await ready()), 'cream when everything is bought');
}));
