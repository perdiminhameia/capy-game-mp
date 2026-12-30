// The second half of the beach as a phone sees it: hints about new things, sounds, the ending and its hat.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { setup, pointer } from './ui-helpers.js';
import { beach, early } from './fixtures.js';
import { PLACES, PROTOCOL, handsStuck, playerCapacity } from '../shared/config.js';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, label, limit = 10000) {
  const end = Date.now() + limit;
  while (!(await check())) { if (Date.now() > end) assert.fail(`never happened: ${label}`); await wait(25); }
}
const me = c => Object.values(c.state.players)[0];
const count = (c, t) => c.messages.filter(m => m.t === t).length;
const show = (page, id) => page.locator(id).isVisible();
const read = (page, id) => page.locator(id).textContent();
const stored = (page, key) => page.evaluate(k => localStorage.getItem(k), key);
const closet = async page => JSON.parse(await stored(page, 'closet'));
const NOTES = ['vendor', 'freezer', 'acaiBar', 'chairs', 'truck', 'net', 'jaguar', 'savings'];
async function shot(page, name) {
  if (!process.env.CAPY_SHOTS) return;
  await mkdir('tests/out/places', { recursive: true });
  await page.screenshot({ path: `tests/out/places/${name}.png`, timeout: 2500 });
}
async function using(fn, options = {}) {
  const c = await setup({ stubWorld: true, ...options });
  try { await fn(c, c.page); assert.deepEqual(c.errors, []); } finally { await c.close(); }
}
// A phone that knows the beach: no first steps and no hints, except those left out of `seen`.
async function veteran(page, seen = NOTES, extra = {}) {
  await page.evaluate(([notes, extra]) => {
    localStorage.setItem('guideDone:summer', '1');
    localStorage.setItem('upgradesSeen', '1');
    for (const note of notes) localStorage.setItem(`guideNote:summer:${note}`, '1');
    for (const [key, value] of Object.entries(extra)) localStorage.setItem(key, value);
  }, [seen, extra]);
}
async function arrived(c, page = c.page) {
  await until(() => page.evaluate(() => !document.querySelector('#game').hidden && window.worldTrace?.view && document.querySelector('#arrival').hidden), 'in the game');
}
const welcome = c => c.socket.send(JSON.stringify({ t: 'welcome', v: PROTOCOL, you: me(c).id, S: c.state, away: 0 }));
// The beach just before its castle.
function almost() {
  const S = beach();
  delete S.unlocked.castle;
  S.guests = [];
  return S;
}
function finish(c) {
  c.state.unlocked.castle = true;
  Object.assign(c.state, { done: true, doneIn: ['spring', 'summer'] });
  c.snap([{ e: 'unlock', id: 'castle' }, { e: 'done', ...PLACES.summer.unlocks.castle.pad }]);
}
// The card and its buttons are whole, on the screen and below the trip's banner, without scrolling.
async function fits(page, what) {
  const card = await page.locator('#celebration .card').evaluate(e => ({ scroll: e.scrollHeight, height: e.clientHeight, width: e.scrollWidth - e.clientWidth }));
  assert.ok(card.scroll <= card.height && card.width <= 0, `${what}: ${JSON.stringify(card)}`);
  const trip = await show(page, '#trip') ? await page.locator('#trip').boundingBox() : null, { width, height } = page.viewportSize();
  for (const button of await page.locator('.celebration-actions button:visible').all()) {
    const box = await button.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= width && box.y + box.height <= height && box.height >= 44 && (!trip || box.y > trip.y + trip.height), `${what}: ${JSON.stringify([box, trip])}`);
  }
}

test('the ending of the beach: its own words and hat below the fireworks, once, and the way back to spring', () => using(async (c, p) => {
  await veteran(p);
  await c.join();
  await arrived(c);
  await p.locator('#closet').click();
  assert.equal(await show(p, '#closetSheet'), true);
  finish(c);
  await until(() => show(p, '#celebration'), 'celebration');
  assert.equal(await show(p, '#closetSheet'), false, 'nothing else in the way');
  assert.equal(await read(p, '#celebrationTitle'), 'Que praia linda!');
  assert.match(await read(p, '#celebrationText'), /castelo de areia.*fogos/);
  assert.equal(await read(p, '#celebrationPrize'), 'Vocês ganharam o Castelinho de areia! Está no guarda-roupa.');
  assert.equal(await p.locator('#celebrationPrize img').getAttribute('src'), '/art/clothes/sandcastle.png');
  assert.equal(await show(p, '#keep'), true);
  assert.equal(await read(p, '#goSpring'), 'Ir para a Primavera');
  assert.equal(await show(p, '#goBeach'), true);
  assert.equal(await read(p, '#goBeach'), 'Ir para a fazenda');
  assert.equal(await p.locator('#celebration [role=dialog]').getAttribute('aria-describedby'), 'celebrationText celebrationPrize');
  assert.equal(await stored(p, 'celebratedPlace:summer:first'), '1');
  assert.equal(await stored(p, 'celebrated'), null, "spring's key is spring's");
  assert.deepEqual((await closet(p)).owned, ['sandcastle'], 'and not the beach hat of spring');
  for (const [width, height] of [[375, 667], [320, 568], [568, 320]]) {
    await p.setViewportSize({ width, height });
    await wait(600);
    const card = await p.locator('#celebration .card').boundingBox();
    assert.ok(card.y >= height * 0.45, `${width}: the sky stays free ${JSON.stringify(card)}`);
    assert.equal(await p.evaluate(([x, y]) => document.elementFromPoint(x, y).id, [width / 2, height * 0.35]), 'world', 'and can be touched');
    await fits(p, `${width}x${height}`);
    await shot(p, `20-party-${width}`);
  }
  await p.locator('#room').click();
  const card = await p.locator('#celebration .card').boundingBox();
  assert.equal(await p.evaluate(([x, y]) => !!document.elementFromPoint(x, y).closest('#roomSheet'), [card.x + card.width / 2, card.y + card.height / 2]), true, 'a sheet opens over the card');
  await p.locator('#roomClose').click();
  // One can walk about while the fireworks are on.
  await pointer(p, 'pointerdown', 280, 120); await pointer(p, 'pointermove', 320, 120);
  await until(() => c.messages.some(m => m.t === 'move' && m.moving && m.in === 'summer'), 'walking');
  await pointer(p, 'pointerup', 320, 120);
  c.state.trip = { to: 'spring', by: me(c).id, left: 8 }; c.snap();
  await until(() => show(p, '#trip'), 'somebody else wants to leave');
  assert.equal(await p.locator('#goSpring').isDisabled(), true);
  await fits(p, 'countdown at 568x320');
  await shot(p, '21-party-trip-568');
  c.state.trip = null; c.snap();
  await until(() => p.locator('#goSpring').isEnabled(), 'trip off');
  await p.locator('#goSpring').evaluate(b => { b.click(); b.click(); });
  await until(() => count(c, 'travel') === 1, 'asked once');
  assert.deepEqual(c.messages.find(m => m.t === 'travel'), { t: 'travel', to: 'spring' });
  assert.equal(await show(p, '#celebration'), false);
  c.snap([{ e: 'done' }]); await wait(200);
  assert.equal(await show(p, '#celebration'), false, 'never twice');
  await p.reload(); await c.join(); await arrived(c);
  c.snap([{ e: 'done' }]); await wait(200);
  assert.equal(await show(p, '#celebration'), false, 'also after a reload');
  assert.deepEqual((await closet(p)).owned, ['sandcastle']);
  await p.locator('#room').click();
  assert.equal(await p.locator('[data-place=summer] [aria-label=Concluída]').count(), 1, 'a star for the summer');
  assert.equal(await p.locator('[data-place=spring] [aria-label=Concluída]').count(), 1);
  await shot(p, '22-seasons-both-done');
}, { welcomeState: almost, sharedRoom: true }));

test('in public too the beach ends with its hat, and the card closes on keeping on', () => using(async (c, p) => {
  const room = { id: 'abcdefghijklmnop', name: 'Praia do Sol', players: 0, places: 4 };
  c.setRooms([room]);
  await p.goto(new URL(`/?room=${room.id}`, p.url()).href);
  await veteran(p);
  await p.locator('#play').click();
  await arrived(c);
  finish(c);
  await until(() => show(p, '#celebration'), 'celebration');
  assert.equal(await stored(p, `celebratedPlace:summer:${room.id}`), '1');
  await until(async () => (await closet(p))?.owned.includes('sandcastle'), 'the hat');
  await p.locator('#keep').click();
  assert.equal(await show(p, '#celebration'), false);
  assert.equal(count(c, 'travel'), 0);
}, { publicMode: true, welcomeState: almost }));

test('spring ends as ever, and its buttons need no scrolling on a sideways phone while the trip counts down', () => using(async (c, p) => {
  await c.join(); await arrived(c);
  await p.setViewportSize({ width: 568, height: 320 });
  Object.assign(c.state, { unlocked: { statue: true }, doneIn: ['spring'], done: true, place: 'spring' });
  c.snap([{ e: 'done' }]);
  await until(() => show(p, '#celebration'), 'celebration');
  assert.equal(await read(p, '#celebrationTitle'), 'Que lugar maravilhoso!');
  assert.match(await read(p, '#celebrationPrize'), /Chapéu de praia/);
  assert.equal(await p.locator('#celebration.party').count(), 0);
  assert.equal(await show(p, '#goSpring'), false);
  c.state.trip = { to: 'summer', by: me(c).id, left: 8 }; c.snap();
  await until(() => show(p, '#trip'), 'banner');
  await fits(p, 'spring under the countdown');
  await shot(p, '23-spring-trip-568');
  await p.setViewportSize({ width: 320, height: 568 });
  await wait(100);
  await fits(p, 'and upright');
}));

test('a done that happened just before leaving still gives the hat of the place that was left', () => using(async (c, p) => {
  await veteran(p);
  await c.join(); await arrived(c);
  c.state = { ...early(), place: 'spring', doneIn: ['spring', 'summer'], trip: null, players: c.state.players, time: c.state.time };
  c.snap([{ e: 'done' }, { e: 'arrive', place: 'spring' }]);
  await until(async () => (await closet(p))?.owned.includes('sandcastle'), 'the hat');
  assert.deepEqual((await closet(p)).owned, ['sandcastle']);
  assert.equal(await show(p, '#celebration'), false);
}, { welcomeState: almost }));

const paid = helpedIn => JSON.stringify({ shells: 10, owned: [], look: {}, seen: [], helped: [], helpedIn });
const finishedSpring = () => ({ ...early(), place: 'spring', doneIn: ['spring', 'summer'], done: true, unlocked: { statue: true }, trip: null });

test('who helped at the beach and was away at the end finds its hat; a visitor does not', () => using(async (c, p) => {
  await p.evaluate(v => localStorage.setItem('closet', v), paid(['summer:otherroom']));
  await p.reload(); await c.join(); await arrived(c);
  await wait(200);
  assert.deepEqual((await closet(p)).owned, [], 'helped in another room, and saw no ending here');
  await p.evaluate(v => localStorage.setItem('closet', v), paid(['summer:first']));
  await p.reload(); await c.join(); await arrived(c);
  await until(async () => (await closet(p)).owned.includes('sandcastle'), 'the hat');
  assert.deepEqual((await closet(p)).owned, ['sandcastle'], "helping at the beach is no help with spring's");
  await until(async () => (await read(p, '#toast')) === 'Vocês terminaram! Seu Castelinho de areia está no guarda-roupa', 'said');
  assert.equal(await show(p, '#celebration'), false);
}, { welcomeState: finishedSpring }));

test('the safety copy brings back who helped at the beach, and stays small enough', () => using(async (c, p) => {
  const id = 'f'.repeat(32);
  c.kept = Buffer.from(JSON.stringify({ id, n: 'Riky', c: 'sky', s: 70, o: [], l: { hat: 'towel' }, h: [], i: ['summer:first'], r: [] })).toString('base64url');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.locator('#join button[type=submit]').click();
  await arrived(c);
  await until(async () => (await closet(p))?.owned.includes('sandcastle'), 'the hat');
  await until(() => c.kept && JSON.parse(Buffer.from(c.kept, 'base64url')).o.includes('sandcastle'), 'copied with it');
  // A phone that has everything still gets all of it into one cookie.
  const copy = await p.evaluate(async () => {
    const { CLOTHES } = await import('/shared/wardrobe.js'), { pack } = await import('/keep.js');
    const ids = [0, 1, 2, 3, 4, 5, 6, 7].map(n => `abcdefghijklmn0${n}`);
    localStorage.setItem('name', 'Maria Eduard');
    localStorage.setItem('closet', JSON.stringify({ shells: 1000000, owned: Object.keys(CLOTHES).filter(id => CLOTHES[id].price !== 0), look: { hat: 'sandcastle', shirt: 'float', shoes: 'petals' }, helped: ids, helpedIn: ids.map(id => `summer:${id}`) }));
    localStorage.setItem('myRooms', JSON.stringify(ids.map(id => ({ id, name: 'Sala' }))));
    return pack();
  });
  assert.ok(copy.length <= 900, String(copy.length));
  const data = JSON.parse(Buffer.from(copy, 'base64url'));
  assert.ok(data.o.includes('sandcastle'));
  assert.ok(!data.i?.length, 'a hat already owned needs no help entries');
}, { welcomeState: finishedSpring }));

test('each prize says how to get it', () => using(async (c, p) => {
  await c.join(); await arrived(c);
  await p.locator('#closet').click();
  for (const [id, words] of [['beach', 'Terminem a Primavera para ganhar'], ['sandcastle', 'Terminem o Verão para ganhar']]) {
    await p.locator(`[data-id=${id}]`).click();
    assert.equal(await read(p, '#closetAction'), words);
    assert.equal(await p.locator('#closetAction').isDisabled(), true);
    assert.ok((await p.locator(`[data-id=${id}]`).getAttribute('aria-label')).endsWith(`Prêmio. ${words}`));
  }
  await p.setViewportSize({ width: 320, height: 568 });
  await wait(300);
  const button = await p.locator('#closetAction').boundingBox();
  assert.ok(button.x >= 0 && button.x + button.width <= 320 && button.y + button.height <= 568, JSON.stringify(button));
  await shot(p, '24-closet-prize-320');
}));

test('the first steps say to stop where things are taken', () => using(async (c, p) => {
  await c.join(); await arrived(c);
  me(c).carry = []; welcome(c);
  await until(async () => (await read(p, '#guideText')) === 'Arraste o dedo para andar', 'first step');
  await pointer(p, 'pointerdown', 180, 350); await pointer(p, 'pointermove', 220, 350);
  await until(async () => (await read(p, '#guideText')) === 'Pare na árvore para pegar laranjas', 'stop at the tree');
}));

// Hints stay 5 s: shortened here, so that all of them pass in one test.
const quickNotes = page => page.addInitScript(() => {
  const later = window.setTimeout;
  window.setTimeout = (fn, ms, ...rest) => later(fn, ms === 5000 ? 900 : ms, ...rest);
});

test('the hints about new things: one at a time, each once, never over a trip, a sheet or a celebration', () => using(async (c, p) => {
  await quickNotes(p);
  await p.reload();
  await veteran(p, ['vendor', 'freezer'], { upgradesSeen: '0' });
  await c.join(); await arrived(c);
  const toast = () => read(p, '#toast');
  const words = {
    acaiBar: 'Açaí! Pegue a tigela e leve às frutas!',
    chairs: 'Fique parado na marca da areia para trazer o guarda-sol',
    truck: 'O caminhão espera até o último queijo. Espete, asse e sirva!',
    net: 'Pare no fim do píer: a rede de camarão enche mais rápido',
    jaguar: 'A onça chegou! Ela ajuda a empurrar o guarda-sol',
  };
  const silent = async (what) => { await wait(1800); assert.doesNotMatch(await toast(), /Açaí|cadeiras|caminhão|píer|onça/, what); };
  await silent('during a trip');
  assert.equal(await stored(p, 'guideNote:summer:acaiBar'), null);
  await p.locator('#upgrades').click(); // the sheet is open when the trip ends
  c.state.trip = null; c.snap();
  await silent('under a sheet');
  await p.locator('#close').click();
  await until(async () => await toast() === words.acaiBar, 'açaí');
  assert.equal(await show(p, '#guide'), false, 'no two hints at once');
  await p.locator('#room').click();
  await until(async () => await toast() === '', 'put away');
  assert.equal(await stored(p, 'guideNote:summer:acaiBar'), null, 'not read yet');
  await p.locator('#roomClose').click();
  await until(async () => await toast() === words.acaiBar, 'again');
  c.snap([{ e: 'join', name: 'Leo' }]);
  await until(async () => await toast() === 'Leo chegou', 'news come first');
  assert.equal(await stored(p, 'guideNote:summer:acaiBar'), null);
  const seen = [];
  const next = async (key) => {
    await until(async () => await toast() === words[key], key);
    assert.equal(await show(p, '#guide'), false);
    await p.setViewportSize({ width: 320, height: 568 });
    const box = await p.locator('#toast').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 320, `${key}: ${JSON.stringify(box)}`);
    await shot(p, `25-hint-${key}-320`);
    await until(async () => await stored(p, `guideNote:summer:${key}`) === '1', `${key} told`);
    seen.push(key);
  };
  await next('acaiBar');
  await next('chairs'); // two pairs of chairs, one hint; the truck is still away
  await next('net');
  await next('jaguar');
  await silent('the truck has not come');
  assert.equal(await stored(p, 'guideNote:summer:truck'), null);
  c.state.movers.truck.here = true; c.snap();
  await next('truck');
  await p.reload(); await c.join(); await arrived(c);
  await silent('once per phone');
}, {
  welcomeState: () => {
    const S = beach();
    S.guests = []; S.movers.truck.here = false;
    S.trip = { to: 'spring', by: 'somebody', left: 8 };
    return S;
  },
}));

test('the sandcastle explains itself once, when coins are nothing new any more', () => using(async (c, p) => {
  await quickNotes(p);
  await p.reload();
  await veteran(p, NOTES.filter(note => note !== 'savings'));
  await c.join(); await arrived(c);
  await wait(1200);
  assert.equal(await read(p, '#toast'), '', 'not among the first things');
  c.state.unlocked.vendor = c.state.unlocked.freezer = true; c.snap();
  await until(async () => await read(p, '#toast') === 'Sobraram moedas? Guarde no castelo de areia, ou deixe para o fim', 'the hint');
  await until(async () => await stored(p, 'guideNote:summer:savings') === '1', 'told');
}, { welcomeState: () => { const S = beach(); S.unlocked = { palm2: true, tideB: true }; S.guests = []; return S; } }));

test('every half-made food has somewhere to go, until that machine is full', () => {
  const S = beach();
  S.guests = [];
  const takers = { tigela: 'toppings', queijo: 'skewer', espetinho: 'grill', camaraoCru: 'breading', empanado: 'fryer' };
  for (const [item, machine] of Object.entries(takers)) {
    const player = { carry: Array(playerCapacity(S)).fill(item) };
    assert.equal(handsStuck(S, player), false, item);
    S.machines[machine].in = PLACES.summer.stations[machine].maxIn;
    assert.equal(handsStuck(S, player), true, `${item}: ${machine} is full`);
  }
});

test('hints wait for the first steps and the compost basket; half-made food has somewhere to go', () => using(async (c, p) => {
  await veteran(p, NOTES.filter(n => n !== 'acaiBar'));
  await p.evaluate(() => localStorage.removeItem('guideDone:summer'));
  await c.join(); await arrived(c);
  const guide = () => read(p, '#guideText');
  await wait(1200);
  assert.equal(await read(p, '#toast'), '', 'the first steps come first');
  assert.match(await guide(), /Arraste/);
  await veteran(p, NOTES);
  const full = item => { me(c).carry = Array(4).fill(item); };
  const flow = setInterval(() => c.snap(), 80);
  try {
    await p.reload(); await c.join(); await arrived(c);
    full('espetinho'); welcome(c);
    await wait(6500);
    assert.doesNotMatch(await guide(), /composteira/, 'the grill takes them');
    c.state.machines.grill.in = 10;
    await until(async () => /composteira/.test(await guide()), 'the grill is full', 12000);
    me(c).carry = [];
    await until(async () => !/composteira/.test(await guide()), 'gone');
  } finally { clearInterval(flow); }
}, { welcomeState: () => { const S = beach(); S.guests = []; return S; } }));

test('the truck says bip bip, loud all over the beach, grill and fryer sizzle, the ending has fireworks, and mute is mute', () => using(async (c, p) => {
  await p.evaluate(async () => {
    const { Audio } = await import('/audio.js');
    window.heard = [];
    for (const name of ['tone', 'hiss', 'honk', 'sizzle', 'fireworks']) {
      const original = Audio.prototype[name];
      Audio.prototype[name] = function (...args) {
        window.gameAudio = this;
        if (this.playing) window.heard.push([name, ...args]);
        return original.apply(this, args);
      };
    }
  });
  await veteran(p);
  await c.join(); await arrived(c);
  await until(() => p.evaluate(() => window.gameAudio?.playing), 'sound on');
  const of = name => p.evaluate(n => heard.filter(h => h[0] === n).map(h => h.slice(1)), name);
  const clear = () => p.evaluate(() => { heard.length = 0; });
  const horn = async () => (await of('tone')).filter(tone => tone[4] === 'square');
  const loudest = async () => Math.max(0, ...(await horn()).map(([, , volume]) => volume));
  await clear();
  c.snap([{ e: 'made', item: 'aguaCoco', at: 'opener' }]);
  c.snap([{ e: 'honk', x: me(c).x, z: me(c).z + 2 }]);
  await until(async () => (await of('honk')).length, 'honk');
  const near = await loudest();
  assert.equal((await horn()).length, 4, 'bip bip');
  assert.equal((await of('hiss')).length, 0, 'the other machines are quiet');
  await wait(1100);
  assert.equal((await of('honk')).length, 1, 'once');
  await clear();
  c.snap([{ e: 'honk', x: me(c).x, z: me(c).z + 30 }]);
  await until(async () => (await of('honk')).length, 'far honk');
  const far = await loudest();
  assert.ok(far === near && near > 0.035, `as loud from far, and louder than anything else: ${near} ${far}`);
  for (const at of ['grill', 'fryer']) {
    await wait(1000); await clear();
    c.snap([{ e: 'made', item: at, at }]);
    await until(async () => (await of('sizzle')).length === 1, `${at} sizzles`);
    assert.ok((await of('hiss'))[0][1] <= 0.02, 'quiet');
  }
  await clear();
  c.snap([{ e: 'done' }]);
  await until(async () => (await of('hiss')).length >= 2, 'the first rocket');
  assert.equal((await of('fireworks')).length, 1);
  await until(async () => (await of('hiss')).length >= 4, 'and more of them');
  await p.locator('#mute').click();
  await clear();
  c.snap([{ e: 'honk', x: 0, z: 0 }, { e: 'made', at: 'grill' }, { e: 'done' }]);
  await wait(2600);
  assert.deepEqual(await p.evaluate(() => heard), []);
  await p.locator('#mute').click();
  // Leaving the beach, its fireworks stay there.
  c.state = { ...early(), place: 'spring', doneIn: ['spring', 'summer'], trip: null, players: c.state.players, time: c.state.time };
  c.snap([{ e: 'arrive', place: 'spring' }]);
  await arrived(c);
  await until(async () => (await p.evaluate(() => gameAudio.place)) === 'spring', 'spring again');
  await clear();
  c.snap([{ e: 'done' }]);
  await wait(3000);
  assert.deepEqual([await of('hiss'), await of('fireworks')], [[], []], 'spring ends as ever');
}, { welcomeState: almost }));

test('sent back to the start during the pause of a journey, the start screen is free and the next game too', () => using(async (c, p) => {
  // A page nobody sees draws nothing: the arrival stays up.
  await p.evaluate(() => { window.requestAnimationFrame = () => 0; });
  await c.join();
  await until(() => show(p, '#arrival'), 'arriving at the beach');
  assert.equal(await p.locator('#game').evaluate(e => e.inert), true);
  c.socket.send(JSON.stringify({ t: 'err', code: 'room' }));
  await until(() => show(p, '#start'), 'start screen');
  assert.equal(await show(p, '#arrival'), false);
  assert.equal(await p.locator('#game').evaluate(e => e.inert), false);
  await p.locator('#name').click({ timeout: 2000 });
  await p.locator('#join button[type=submit]').click({ timeout: 2000 });
  await until(() => p.evaluate(() => !document.querySelector('#game').hidden), 'in again');
  assert.equal(await p.locator('#game').evaluate(e => e.inert), false);
  await p.locator('#emote').click({ timeout: 2000 });
}, { welcomeState: () => beach() }));
