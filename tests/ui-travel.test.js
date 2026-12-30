import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { setup, pointer } from './ui-helpers.js';
import { beach, early } from './fixtures.js';
import { PLACES, PROTOCOL, TRIP_SECONDS } from '../shared/config.js';

const S0 = () => ({ ...early(), place: 'spring', doneIn: [], trip: null });
const S1 = () => ({ ...S0(), done: true, unlocked: { statue: true }, doneIn: ['spring'] });
function freshBeach() {
  const S = beach();
  Object.assign(S, { unlocked: {}, wallet: 6, time: 1, movers: {}, piles: {}, helpers: [], pads: {}, guests: [], machines: { opener: { in: 0, out: 0, p: 0 } } });
  Object.assign(S.players.p1, { ...PLACES.summer.spawn, carry: [] });
  return S;
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, label, limit = 8000) {
  const end = Date.now() + limit;
  while (!(await check())) { if (Date.now() > end) assert.fail(`never happened: ${label}`); await wait(25); }
}
const me = (c, index = 0) => Object.values(c.state.players)[index];
const count = (c, t) => c.messages.filter(m => m.t === t).length;
const button = (page, to) => page.locator(`[data-to=${to}]`);
const show = (page, id) => page.locator(id).isVisible();
const read = (page, id) => page.locator(id).textContent();
const view = page => page.evaluate(() => window.worldTrace);
const stored = (page, key) => page.evaluate(k => localStorage.getItem(k), key);
async function shot(page, name) {
  if (!process.env.CAPY_SHOTS) return;
  await mkdir('tests/out/places', { recursive: true });
  await page.screenshot({ path: `tests/out/places/${name}.png`, timeout: 2500 });
}
async function using(fn, options = {}) {
  const c = await setup({ stubWorld: true, ...options });
  try { await fn(c, c.page); assert.deepEqual(c.errors, []); } finally { await c.close(); }
}
function land(c, make, events = []) {
  const S = make(), place = S.place || 'spring';
  for (const p of Object.values(c.state.players)) {
    S.players[p.id] = { ...p, ...PLACES[place].spawn, carry: [], moving: false, ry: 0 };
  }
  delete S.players.p1; delete S.players.p2;
  c.state = S;
  c.snap(events);
}
async function aim(page, target) {
  const value = await page.locator('#guideArrow').boundingBox(), box = await page.locator(target).boundingBox();
  assert.ok(Math.abs(value.x + value.width / 2 - box.x - box.width / 2) < 4);
}

test('seasons: a locked card, a completed card and a one-time hint for a returning spring player', () => using(async (c, p) => {
  await c.join();
  await p.locator('#room').click();
  assert.equal(await p.locator('#roomSheet [role=dialog]').getAttribute('aria-labelledby'), 'roomSheetTitle');
  assert.match(await read(p, '#places'), /Nível 1 · PrimaveraFácil.*Vocês estão aqui.*Nível 2 · VerãoMédio.*Terminem a Primavera para abrir/s);
  assert.match(await read(p, '#places'), /Nível 3 · OutonoDifícil.*Terminem o Verão para abrir/s);
  assert.match(await read(p, '.seasons-later'), /Nível 4 · InvernoMaster Chef · Em breve/);
  assert.equal(await button(p, 'summer').count(), 0);
  await p.setViewportSize({ width: 320, height: 568 });
  await shot(p, '01-locked-320');
  await p.locator('#roomClose').click();
  Object.assign(c.state, { unlocked: { statue: true }, doneIn: ['spring'], done: true });
  c.snap();
  await until(async () => await read(p, '#guideText') === 'A praia abriu!', 'unlocked hint');
  await aim(p, '#room');
  await shot(p, '02-house-hint-320');
  await p.locator('#room').click();
  assert.equal(await p.locator('[aria-current=location]').getAttribute('data-place'), 'spring');
  assert.equal(await p.locator('[data-place=spring] [aria-label=Concluída]').count(), 1);
  assert.equal(await button(p, 'summer').isEnabled(), true);
  await shot(p, '03-seasons-open-320');
  await p.locator('#roomClose').click();
  await until(async () => await read(p, '#guideText') !== 'A praia abriu!', 'hint disappears');
  assert.equal(await stored(p, 'beachSeen'), '1');
}, { welcomeState: S0, storageFails: true }));

test('two people can choose at once; both phones follow the winning request and either can stop it', () => using(async (c, p) => {
  const other = await c.another();
  await c.join(); await c.join('Leo', other);
  await Promise.all([p.locator('#room').click(), other.locator('#room').click()]);
  await Promise.all([p, other].map(page => button(page, 'summer').evaluate(b => { b.click(); b.click(); })));
  await until(() => count(c, 'travel') === 2, 'one request per phone');
  assert.deepEqual(c.messages.filter(m => m.t === 'travel'), [{ t: 'travel', to: 'summer' }, { t: 'travel', to: 'summer' }]);
  // The server chooses one request before either client hears a result.
  c.state.trip = { to: 'summer', by: me(c).id, left: TRIP_SECONDS };
  c.snap([{ e: 'trip', pid: me(c).id, to: 'summer' }]);
  for (const [page, width, height] of [[p, 320, 568], [other, 568, 320]]) {
    await page.setViewportSize({ width, height });
    await until(() => show(page, '#trip'), 'shared banner');
    assert.equal(await read(page, '#tripText'), 'Ana quer ir para o Verão! Partindo em 8…');
    assert.match(await read(page, '#tripStatus'), /Partindo em 8 segundos/);
    const b = await page.locator('#trip').boundingBox(), w = await page.locator('.wallet').boundingBox(), carry = await page.locator('#carry').boundingBox();
    assert.ok(b.x >= 0 && b.x + b.width <= width && b.y >= w.y + w.height && b.y + b.height < carry.y);
    await pointer(page, 'pointerdown', width / 2, height / 2);
    assert.equal(await show(page, '#stick'), true);
    await pointer(page, 'pointerup', width / 2, height / 2);
    await shot(page, `04-trip-${width}`);
  }
  c.state.trip.left = 5.9; c.snap();
  await until(async () => (await read(p, '#tripText')).endsWith('6…'), 'countdown');
  assert.match(await read(p, '#tripStatus'), /8 segundos/, 'do not announce every second');
  await other.locator('#stay').evaluate(b => { b.click(); b.click(); });
  await until(() => count(c, 'stay') === 1, 'one cancellation');
  c.state.trip = null; c.snap([{ e: 'stay', pid: me(c, 1).id }]);
  for (const page of [p, other]) {
    await until(async () => !await show(page, '#trip') && (await read(page, '#toast')).includes('Leo preferiu ficar aqui'), 'named cancellation');
    await page.locator('#room').click();
    assert.equal(await button(page, 'summer').isDisabled(), true);
  }
  await until(() => button(p, 'summer').isEnabled(), 'can ask again', 6200);
  assert.equal(count(c, 'travel'), 2);
}, { welcomeState: S1, sharedRoom: true }));

test('arrival changes the simulation view, world, position, wallet and HUD together, even with a sheet or wardrobe open', () => using(async (c, p) => {
  await c.join();
  c.state.players.other = { ...me(c), id: 'other', name: 'Longe', x: 999 };
  c.state.trip = { to: 'summer', by: me(c).id, left: 1 };
  c.snap([{ e: 'join', name: 'Longe' }]);
  await until(async () => (await read(p, '#names')).includes('Longe'), 'old arrow');
  await p.locator('#room').click();
  assert.equal(await button(p, 'summer').isDisabled(), true);
  await shot(p, '05-trip-with-sheet');
  delete c.state.players.other;
  land(c, beach, [{ e: 'unlock', id: 'juicer' }, { e: 'arrive', place: 'summer' }, { e: 'upgrade', id: 'shoes', level: 1 }]);
  await until(() => show(p, '#arrival'), 'visible transition');
  assert.equal(await read(p, '#arrivalTitle'), 'Verão · Médio');
  await shot(p, '06-arrival-summer');
  assert.equal(await read(p, '#wallet'), '940');
  assert.equal((await read(p, '#names')).trim(), '');
  assert.equal(await show(p, '#roomSheet'), false);
  assert.equal(await show(p, '#trip'), false);
  assert.equal(await show(p, '#carry'), false);
  await until(async () => !await show(p, '#arrival'), 'faded back to game');
  const trace = await view(p);
  assert.equal(trace.built, 'spring');
  assert.deepEqual(trace.changes, ['summer']);
  assert.deepEqual(trace.resets, ['spring', 'summer']);
  assert.deepEqual(trace.events.slice(-1), [{ place: 'summer', list: [{ e: 'arrive', place: 'summer' }, { e: 'upgrade', id: 'shoes', level: 1 }] }]);
  assert.deepEqual([trace.view.players[me(c).id].x, trace.view.players[me(c).id].z], [PLACES.summer.spawn.x, PLACES.summer.spawn.z]);
  assert.doesNotMatch(await read(p, '#toast'), /Máquina de suco|Longe/);
  await p.locator('#room').click();
  assert.equal(await p.locator('[aria-current=location]').getAttribute('data-place'), 'summer');
  assert.equal(await button(p, 'spring').isEnabled(), true);
  await shot(p, '07-seasons-at-beach');
  await p.locator('#roomClose').click();
  await p.locator('#upgrades').click();
  assert.match(await read(p, '#upgradeList'), /Chinelo de dedo.*48.*Sacola de praia/s);
  await shot(p, '08-summer-upgrades');
  await p.locator('.buy').first().click();
  await until(() => count(c, 'buy'), 'buy sent');
  assert.deepEqual(c.messages.find(m => m.t === 'buy'), { t: 'buy', id: 'shoes', in: 'summer' });
  await p.locator('#close').click();
  await pointer(p, 'pointerdown', 150, 380);
  await pointer(p, 'pointermove', 200, 380);
  await until(() => c.messages.some(m => m.t === 'move' && m.in === 'summer'), 'beach movement tagged');
  await p.locator('#closet').click();
  await p.locator('[data-id=frog]').click();
  c.state.trip = { to: 'spring', by: me(c).id, left: 1 };
  c.snap();
  land(c, S1, [{ e: 'arrive', place: 'spring' }]);
  await until(async () => { const t = await view(p); return t.changes.length === 2 && t.view?.place === 'spring'; }, 'back to spring');
  assert.equal(await show(p, '#closetSheet'), false);
  assert.equal(await show(p, '#stick'), false);
  assert.equal(await read(p, '#wallet'), '12');
  assert.equal((await view(p)).view.players[me(c).id].look.hat, 'orange');
  await until(async () => !await show(p, '#arrival'), 'spring transition over');
  await p.locator('#upgrades').click();
  assert.match(await read(p, '#upgradeList'), /Chinelo confortável.*40/s);
}, { welcomeState: S1 }));

test('a locked or disconnected phone lands in the newest place, without setting it twice on a welcome', () => using(async (c, p) => {
  // The same room is still at the beach when the background phone reconnects.
  await c.join();
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); });
  land(c, beach, [{ e: 'arrive', place: 'summer' }]);
  for (let i = 0; i < 8; i++) c.snap([], 40);
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new Event('visibilitychange')); });
  await until(async () => (await view(p)).view?.place === 'summer' && (await view(p)).view.time === c.state.time, 'wake in the newest summer state');
  assert.deepEqual((await view(p)).changes, ['summer']);
  c.socket.close();
  await until(() => count(c, 'join') === 2, 'reconnected');
  await until(async () => (await view(p)).resets.length >= 3, 'welcome reset');
  assert.deepEqual((await view(p)).changes, ['summer'], 'same place does not rebuild');
  assert.equal(await read(p, '#wallet'), '940');
}, { sharedRoom: true, welcomeState: S1 }));

test('a welcome after a disconnected crossing selects the beach even if the world has no setPlace method', () => using(async (c, p) => {
  await p.evaluate(async () => { const { World } = await import('/world.js'); delete World.prototype.setPlace; });
  await c.join();
  c.socket.close();
  land(c, beach); // reconnect sends a welcome, not an arrival event
  await until(async () => count(c, 'join') === 2 && (await view(p))?.view?.place === 'summer', 'welcome in the new place');
  assert.deepEqual((await view(p)).changes, []);
  assert.equal(await read(p, '#wallet'), '940');
  assert.equal(await read(p, '#arrivalTitle'), 'Verão · Médio');
}, { sharedRoom: true, welcomeState: S1 }));

test('a room of the same season that stands differently is drawn anew, one that stands the same is not', () => using(async (c, p) => {
  await c.join();
  await until(async () => (await view(p))?.view?.place === 'summer', 'at the beach');
  const changes = async () => (await view(p)).changes.length, before = await changes();
  assert.deepEqual((await view(p)).layouts, { summer: '3.2' });
  await welcome(c); await wait(300); assert.equal(await changes(), before);
  c.state = { ...c.state, layouts: { summer: '1.1' } }; await welcome(c);
  await until(async () => (await changes()) === before + 1, 'drawn anew'); assert.deepEqual((await view(p)).layouts, { summer: '1.1' });
  assert.equal(await p.locator('#arrival').isHidden() || (await read(p, '#arrivalTitle')) === 'Verão · Médio', true);
  c.state = { ...c.state, layouts: {} }; await welcome(c); await until(async () => (await changes()) === before + 2, 'a room from before layouts');
}, { welcomeState: () => beach('3.2') }));

async function welcome(c) {
  c.socket.send(JSON.stringify({ t: 'welcome', v: PROTOCOL, you: me(c).id, S: c.state, away: 0 }));
}

test('the beach teaches its own loop, announces vendor and ice pops once, and uses the beach compost basket', () => using(async (c, p) => {
  await c.join();
  await until(async () => (await view(p)).view.place === 'summer' && !await show(p, '#arrival'), 'join at beach');
  const guide = async (words) => until(async () => (await read(p, '#guideText')).includes(words), words);
  await guide('Arraste o dedo');
  await pointer(p, 'pointerdown', 180, 350); await pointer(p, 'pointermove', 220, 350);
  await guide('Pare no coqueiro');
  await pointer(p, 'pointerup', 220, 350);
  me(c).carry = ['coco']; c.snap();
  await guide('Pare no balcão');
  await shot(p, '09-beach-guide');
  me(c).carry = ['aguaCoco']; c.snap();
  await guide('a quem está na água');
  c.snap([{ e: 'serve', pid: me(c).id, item: 'aguaCoco' }]);
  await guide('Pegue as moedas');
  c.snap([{ e: 'collect', pid: me(c).id, amount: 8 }]);
  await guide('Pare no quadrado');
  c.state.unlocked.palm2 = true; Object.assign(me(c), PLACES.summer.unlocks.palm2.pad); await welcome(c);
  await until(async () => await stored(p, 'guideDone:summer') === '1', 'beach tutorial remembered');
  assert.equal(await stored(p, 'guideDone'), null);
  const vendor = 'Pare ao lado do vendedor';
  c.state.unlocked.vendor = true; c.snap();
  await until(async () => (await read(p, '#toast')).includes(vendor), 'vendor note');
  await shot(p, '10-vendor-hint');
  c.state.unlocked.freezer = true; c.snap();
  await until(async () => (await read(p, '#toast')).includes('para fazer picolés'), 'freezer note');
  await shot(p, '11-freezer-hint');
  await until(async () => !await read(p, '#toast'), 'note is over');
  c.snap(); assert.equal(await read(p, '#toast'), '');
  const { x, z } = PLACES.summer.stations.compost;
  Object.assign(me(c), { x: x + 1.62, z, carry: ['coco'] }); await welcome(c);
  await p.locator('#toss').click();
  await until(() => count(c, 'drop'), 'drop sent');
  assert.deepEqual(c.messages.find(m => m.t === 'drop'), { t: 'drop', in: 'summer' });
  land(c, S1, [{ e: 'arrive', place: 'spring' }]);
  await guide('Arraste o dedo');
  assert.equal(await stored(p, 'guideDone'), null);
}, { welcomeState: freshBeach }));

test('at a beach that is built already the guide ends with the coins: there is no square left to stand on', () => using(async (c, p) => {
  await c.join();
  await until(async () => (await view(p)).view.place === 'summer' && !await show(p, '#arrival'), 'join at beach');
  const guide = async (words) => until(async () => (await read(p, '#guideText')).includes(words), words);
  await pointer(p, 'pointerdown', 180, 350); await pointer(p, 'pointermove', 220, 350);
  await guide('Pare no coqueiro'); await pointer(p, 'pointerup', 220, 350);
  me(c).carry = ['aguaCoco']; c.snap(); await guide('a quem está na água');
  c.snap([{ e: 'serve', pid: 'somebody', item: 'aguaCoco' }]); await wait(300); await guide('a quem está na água');
  c.snap([{ e: 'serve', pid: me(c).id, item: 'aguaCoco' }]); await guide('Pegue as moedas');
  c.snap([{ e: 'collect', pid: me(c).id, amount: 8 }]);
  await until(async () => await stored(p, 'guideDone:summer') === '1', 'guide over');
  assert.doesNotMatch(await read(p, '#guideText'), /quadrado/);
}, { welcomeState: () => { const S = freshBeach(); S.unlocked.palm2 = true; return S; } }));

test('the trip and arrival chime, waves replace the springs, and the vendor only calls nearby, rarely, and unmuted', () => using(async (c, p) => {
  await p.evaluate(async () => {
    const { Audio } = await import('/audio.js');
    const set = Audio.prototype.setPlace, tone = Audio.prototype.tone;
    window.tones = [];
    Audio.prototype.setPlace = function (...args) { window.gameAudio = this; set.call(this, ...args); };
    Audio.prototype.tone = function (...args) { if (this.playing) window.tones.push(args[0]); tone.call(this, ...args); };
  });
  await c.join();
  await until(() => p.evaluate(() => window.gameAudio?.playing), 'context playing');
  assert.equal(await p.evaluate(() => gameAudio.noise.buffer.duration), 3);
  c.state.trip = { to: 'summer', by: me(c).id, left: 8 };
  c.snap([{ e: 'trip', to: 'summer', pid: me(c).id }]);
  await until(() => p.evaluate(() => tones.includes(392) && tones.includes(466)), 'trip chime');
  land(c, () => { const S = beach(); S.movers.vendor.x = 7; return S; }, [{ e: 'arrive', place: 'summer' }]);
  await until(() => p.evaluate(() => tones.includes(494) && tones.includes(659) && tones.includes(784)), 'arrival chime');
  assert.equal(await p.evaluate(() => gameAudio.noise.buffer.duration), 13);
  assert.equal(await p.evaluate(() => tones.includes(593)), false, 'vendor too far away');
  Object.assign(c.state.movers.vendor, { x: PLACES.summer.spawn.x, z: PLACES.summer.spawn.z - 2 }); c.snap();
  await until(() => p.evaluate(() => tones.includes(593) && tones.includes(704) && tones.includes(527)), 'vendor near');
  await until(async () => !await show(p, '#arrival'), 'transition over');
  assert.equal(await p.evaluate(() => tones.filter(n => n === 593).length), 1, 'no call every frame');
  await p.locator('#mute').click();
  assert.equal(await p.locator('#mute').getAttribute('aria-pressed'), 'true');
  const [before, after] = await p.evaluate(() => {
    const before = tones.length;
    gameAudio.nearVendor(worldTrace.view, Object.values(worldTrace.view.players)[0], performance.now() + 60000);
    gameAudio.events([{ e: 'arrive' }, { e: 'trip' }]);
    return [before, tones.length];
  });
  assert.equal(before, after, 'mute silences events and the vendor');
}, { welcomeState: S1 }));

test('spring celebration keeps the legacy key, shows its hat and invites the whole room to the beach', () => using(async (c, p) => {
  await c.join();
  Object.assign(c.state, { unlocked: { statue: true }, doneIn: ['spring'], done: true });
  c.snap([{ e: 'done' }]);
  await until(() => show(p, '#goBeach'), 'celebration travel button');
  assert.equal(await read(p, '#goBeach'), 'Ir para a praia');
  assert.equal(await show(p, '#keep'), true);
  assert.equal(await stored(p, 'celebrated'), '1');
  assert.deepEqual(JSON.parse(await stored(p, 'closet')).owned, ['beach']);
  await p.setViewportSize({ width: 320, height: 568 });
  await shot(p, '12-celebration-320');
  await p.locator('#goBeach').evaluate(b => { b.click(); b.click(); });
  await until(() => count(c, 'travel') === 1, 'asked once');
  assert.equal(await show(p, '#celebration'), false);
  c.snap([{ e: 'done' }]);
  await wait(200);
  assert.equal(await show(p, '#celebration'), false);
}, { welcomeState: S0 }));

test("the ending of another place celebrates without taking the spring key or giving the spring prize", () => using(async (c, p) => {
  await c.join();
  await until(async () => (await view(p))?.view?.place === 'summer' && !await show(p, '#arrival'), 'beach welcome');
  c.state.unlocked.castle = true;
  c.snap([{ e: 'done' }]);
  await until(() => show(p, '#celebration'), 'a separate celebration');
  assert.equal(await p.locator('#celebrationPrize img').getAttribute('src'), '/art/clothes/sandcastle.png');
  assert.equal(await show(p, '#goBeach'), true);
  assert.equal(await read(p, '#goBeach'), 'Ir para a fazenda');
  await p.locator('#goBeach').click();
  await until(() => count(c, 'travel') === 1, 'farm requested');
  assert.deepEqual(c.messages.find(m => m.t === 'travel'), { t: 'travel', to: 'autumn' });
  assert.equal(await stored(p, 'celebrated'), null);
  assert.equal(await stored(p, 'celebratedPlace:summer:first'), '1');
  await p.reload();
  await c.join();
  await until(async () => (await view(p))?.view?.place === 'summer', 'joined again');
  c.snap([{ e: 'done' }]);
  await wait(250);
  assert.equal(await show(p, '#celebration'), false);
  assert.deepEqual(JSON.parse(await stored(p, 'closet')).owned, ['sandcastle'], "that place's hat and no other");
}, { welcomeState: freshBeach }));

test('visiting a public room at the beach works with denied storage; beach pay never stands for helping spring', () => using(async (c, p) => {
  const room = { id: 'abcdefghijklmnop', name: 'Praia do Sol', players: 0, places: 4 };
  c.setRooms([room]);
  await p.goto(new URL(`/?room=${room.id}`, p.url()).href);
  await p.locator('#play').click();
  await until(async () => (await view(p))?.view?.place === 'summer', 'joined from public invite');
  await until(async () => !await show(p, '#arrival'), 'arrival over');
  c.hearsGot = false;
  c.owed = [{ n: 'summer-first', open: 1, amount: 50, place: 'summer' }];
  c.snap(); c.snap();
  await until(async () => (await read(p, '#shells')) === '50', 'beach shells paid just once');
  const closet = JSON.parse(await stored(p, 'closet'));
  assert.deepEqual(closet.helped, []);
  assert.deepEqual(closet.helpedIn, [`summer:${room.id}`]);
  assert.deepEqual(closet.owned, []);
  await until(() => c.kept && JSON.parse(Buffer.from(c.kept, 'base64url')).i?.includes(`summer:${room.id}`), 'beach help in safety copy');
  assert.deepEqual(JSON.parse(Buffer.from(c.kept, 'base64url')).h, []);
  await p.locator('#room').click();
  await p.locator('#roomWhatsApp').scrollIntoViewIfNeeded();
  const url = decodeURIComponent(await p.locator('#roomWhatsApp').getAttribute('href'));
  assert.match(url, new RegExp(`/\\?room=${room.id}$`));
  await button(p, 'spring').click();
  await until(() => count(c, 'travel') === 1, 'public travel request');
  land(c, S1, [{ e: 'arrive', place: 'spring' }]);
  await until(async () => (await view(p)).view.place === 'spring', 'travel in public mode');
  assert.deepEqual(JSON.parse(await stored(p, 'closet')).owned, [], 'did not help in spring');
  await p.reload();
  await until(async () => JSON.parse(await stored(p, 'closet'))?.helpedIn?.includes(`summer:${room.id}`), 'restored through the copy');
}, { publicMode: true, storageFails: true, welcomeState: freshBeach, browserName: 'chromium' }));

// A room that was begun at the beach (`open`): spring was never finished there.
function begunAtBeach() {
  const S = { ...beach(), open: ['summer'], done: false, doneIn: [], trip: null };
  delete S.unlocked.castle;
  return S;
}

test('in a room begun at the beach spring is open, the way back too, and nobody is told that the beach opened', () => using(async (c, p) => {
  await c.join();
  await until(async () => (await view(p))?.view?.place === 'summer' && !await show(p, '#arrival'), 'join at beach');
  assert.equal(await read(p, '#arrivalTitle'), 'Verão · Médio');
  await p.locator('#room').click();
  assert.equal(await p.locator('[aria-current=location] h4').textContent(), 'Nível 2 · VerãoMédio');
  assert.equal(await button(p, 'spring').isEnabled(), true);
  assert.equal(await p.locator('[aria-label=Concluída]').count(), 0);
  await p.locator('#roomClose').click();
  // At spring, in the same room: the beach stays open although spring was never finished.
  land(c, () => ({ ...S0(), open: ['summer'] }), [{ e: 'arrive', place: 'spring' }]);
  await until(async () => (await view(p)).view?.place === 'spring' && !await show(p, '#arrival'), 'at spring');
  c.snap(); await wait(300);
  assert.notEqual(await read(p, '#guideText'), 'A praia abriu!');
  await p.locator('#room').click();
  assert.equal(await button(p, 'summer').isEnabled(), true);
  assert.equal(await p.locator('[data-place=spring] [aria-label=Concluída]').count(), 0);
  await shot(p, '13-spring-of-a-beach-room');
  await button(p, 'summer').click();
  await until(() => count(c, 'travel') === 1, 'back to the beach is asked');
}, { welcomeState: begunAtBeach }));

test('a phone that only looks at the seasons of a beach room still hears later that a beach opened', () => using(async (c, p) => {
  await c.join();
  await p.locator('#room').click();
  assert.equal(await button(p, 'summer').isEnabled(), true);
  assert.equal(await stored(p, 'beachSeen'), null);
  await p.locator('#roomClose').click();
  Object.assign(c.state, { unlocked: { statue: true }, doneIn: ['spring'], done: true });
  c.snap();
  await until(async () => await read(p, '#guideText') === 'A praia abriu!', 'spring really finished');
}, { welcomeState: () => ({ ...S0(), open: ['summer'] }) }));

test('the celebration at the beach leads to spring also where it was never played', () => using(async (c, p) => {
  await c.join();
  await until(async () => (await view(p))?.view?.place === 'summer' && !await show(p, '#arrival'), 'beach welcome');
  c.state.unlocked.castle = true;
  c.snap([{ e: 'done' }]);
  await until(() => show(p, '#goSpring'), 'celebration');
  assert.equal(await read(p, '#goSpring'), 'Ir para a Primavera');
  await p.locator('#goSpring').click();
  await until(() => count(c, 'travel') === 1, 'asked');
  assert.deepEqual(c.messages.find(m => m.t === 'travel'), { t: 'travel', to: 'spring' });
}, { welcomeState: begunAtBeach }));
