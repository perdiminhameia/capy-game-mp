import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { setup, pointer } from './ui-helpers.js';
import { early, beach } from './fixtures.js';
import { PLACES } from '../shared/config.js';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, label, limit = 10000) {
  const end = Date.now() + limit;
  while (!await check()) { if (Date.now() > end) assert.fail(`never happened: ${label}`); await wait(25); }
}
const read = (p, id) => p.locator(id).textContent();
const visible = (p, id) => p.locator(id).isVisible();
const me = c => Object.values(c.state.players)[0];
const autumn = () => {
  const S = early();
  Object.assign(S, { place: 'autumn', doneIn: ['spring', 'summer'], unlocked: {}, pads: {}, machines: {}, sources: {}, guests: [], piles: {}, helpers: [], trip: null });
  Object.assign(S.players.p1, PLACES.autumn.spawn, { carry: [] });
  return S;
};
async function using(options, fn) {
  const c = await setup({ stubWorld: true, ...options });
  try { await fn(c, c.page); assert.deepEqual(c.errors, []); } finally { await c.close(); }
}
async function picture(p, name) {
  await mkdir('tests/out/autumn', { recursive: true });
  await p.screenshot({ path: `tests/out/autumn/${name}.png` });
}

test('start screens and the season sheet show autumn with pictures and its own words', async () => {
  for (const publicMode of [false, true]) await using({ publicMode }, async (c, p) => {
    for (const [w, h] of [[375,553], [390,844], [320,568]]) {
      await p.setViewportSize({ width:w, height:h });
      if (!publicMode) {
        await p.locator('#newRoom').click();
        await p.getByRole('radio', { name:'Nível 3 · Outono, Difícil' }).click();
        assert.equal(await read(p, '#newRoomAbout'), 'Cuidem juntos de uma fazenda.');
        assert.equal(await read(p, '#createRoom'), 'Criar sala na fazenda');
        await picture(p, `home-${w}x${h}`);
      } else {
        await p.getByRole('radio', { name:'Nível 3 · Outono, Difícil' }).click();
        assert.equal(await read(p, '.intro'), 'Cuidem juntos de uma fazenda.');
        assert.equal(await read(p, '#play'), 'Começar na fazenda');
        await picture(p, `public-${w}x${h}`);
      }
      const cards = await p.locator('.season:visible').evaluateAll(es => es.map(e => ({ height:e.getBoundingClientRect().height, scene:!!e.querySelector('svg.scene') })));
      assert.equal(cards.length, 3); assert.ok(cards.every(e => e.height >= 44 && e.scene));
      const action = await p.locator(publicMode ? '#play' : '#createRoom').boundingBox();
      assert.ok(action.y >= 0 && action.y + action.height <= h, `action at ${w}x${h}`);
      const fits = await p.locator('.season:visible .season-words').evaluateAll(es => es.every(e => { const a=e.getBoundingClientRect(), b=e.parentElement.getBoundingClientRect(); return a.left >= b.left && a.right <= b.right; }));
      assert.ok(fits, `season words at ${w}x${h}`);
      if (!publicMode) await p.locator('#newRoomCancel').click();
    }
    if (!publicMode) {
      await c.join(); await p.locator('#room').click();
      assert.match(await read(p, '#places'), /Outono/);
      assert.doesNotMatch(await read(p, '.seasons-later'), /Outono/);
      await picture(p, 'season-sheet.png'.replace('.png', ''));
    }
  });
});

test('farm guide, absent pizza state, and its ending without a hat', () => using({ welcomeState: autumn }, async (c, p) => {
  await c.join();
  await until(async () => !await visible(p, '#arrival'), 'arrival');
  await until(() => visible(p, '#guide'), 'guide');
  const guide = text => until(async () => (await read(p, '#guideText')).includes(text), text);
  const arrowAt = async target => { const x = Math.max(30, Math.min(375 - 30, 375 / 2 + target.x * 17)); const actual = await p.locator('#guideArrow').evaluate(e => parseFloat(e.style.left)); assert.ok(Math.abs(actual - x) < 1, `arrow: ${actual} != ${x}`); };
  await guide('Arraste o dedo para andar');
  await pointer(p, 'pointerdown', 180, 350); await pointer(p, 'pointermove', 220, 350);
  await guide('Pare na parreira para colher uvas'); await arrowAt(PLACES.autumn.stations.vine1); await pointer(p, 'pointerup', 220, 350);
  me(c).carry = ['uva']; c.snap(); await guide('Pare na prensa e espere o suco!'); await arrowAt(PLACES.autumn.stations.press);
  c.state.guests = [{ id:'visitor', st:'wait', want:{ item:'sucoUva', qty:1, got:0 }, x:1, z:3, pool:'tubA', seat:0, kind:'sheep', ry:0, mood:1 }];
  me(c).carry = ['sucoUva']; c.snap(); await guide('Leve o suco a quem está na tina'); await arrowAt(c.state.guests[0]);
  c.snap([{ e:'serve', pid:me(c).id }]); await guide('Pegue as moedas'); await arrowAt(PLACES.autumn.stations.tubA.pile);
  c.snap([{ e:'collect', pid:me(c).id }]); await guide('Pare no quadrado para comprar'); await arrowAt(PLACES.autumn.unlocks.vine2.pad);
  c.state.unlocked.vine2 = true; c.snap();
  await until(() => p.evaluate(() => localStorage.getItem('guideDone:autumn') === '1'), 'guide done');
  c.state.guests = [{ id:'g', st:'sit', want:null, x:0, z:0, pool:'tableA', seat:0, kind:'sheep', ry:0, mood:1 }];
  delete c.state.benches; delete c.state.ovens;
  c.state.unlocked.forno = true; c.state.done = true; c.state.doneIn.push('autumn'); c.snap([{ e:'done' }]);
  await until(() => visible(p, '#celebration'), 'farm celebration');
  assert.equal(await read(p, '#celebrationTitle'), 'Que fazenda aconchegante!');
  assert.equal(await read(p, '#celebrationText'), 'O forno-capivara está aceso. Pizza para todos!');
  assert.equal(await visible(p, '#celebrationPrize'), false);
  await wait(650);
  await picture(p, 'celebration');
}));

test('farm notes appear in order once; opening news is once per phone', () => using({ welcomeState: autumn }, async (c, p) => {
  await p.evaluate(() => { localStorage.setItem('guideDone:autumn','1'); localStorage.setItem('upgradesSeen','1'); });
  await p.addInitScript(() => { const old = window.setTimeout; window.setTimeout = (f, ms, ...args) => old(f, ms === 5000 ? 100 : ms, ...args); });
  await p.reload(); await c.join();
  Object.assign(c.state.unlocked, { vine2:true, tubB:true, pinhao:true, pizza:true, tomate:true }); c.snap();
  const messages = ['Leve pinhão à panela e sirva quentinho!', 'Traga o que falta para montar a pizza', 'Leve a pizza ao forno. Ela nunca queima!', 'A mesa toda divide uma pizza', 'Com tomate sai pizza marguerita!', 'Sobraram moedas? Guarde no forno-capivara, ou deixe para o fim'];
  const seen = [];
  for (let i=0; i<messages.length; i++) {
    await until(async () => { const value = await read(p, '#toast'); if (messages.includes(value) && !seen.includes(value)) seen.push(value); return seen.length > i; }, `note ${i}`, 15000);
  }
  assert.deepEqual(seen, messages);
  for (const key of ['pot','bench','oven','table','bed','savings']) await until(() => p.evaluate(k => localStorage.getItem(`guideNote:autumn:${k}`) === '1', key), key);
}));

test('summer ending asks for the farm and tells news only until visited', () => using({ welcomeState: () => { const S=beach(); delete S.unlocked.castle; S.guests=[]; return S; } }, async (c,p) => {
  await p.evaluate(() => { localStorage.setItem('guideDone:summer','1'); for (const k of ['vendor','freezer','acaiBar','chairs','truck','net','jaguar','savings']) localStorage.setItem(`guideNote:summer:${k}`,'1'); });
  await c.join(); c.state.unlocked.castle = true; c.state.done = true; c.state.doneIn.push('summer'); c.snap([{e:'done'}]);
  await until(() => visible(p, '#celebration'), 'beach celebration');
  assert.equal(await read(p, '#goBeach'), 'Ir para a fazenda');
  await p.locator('#goBeach').click();
  await until(() => c.messages.some(m => m.t === 'travel'), 'travel');
  assert.deepEqual(c.messages.find(m => m.t === 'travel'), { t:'travel', to:'autumn' });
  assert.equal(await p.evaluate(() => localStorage.getItem('farmSeen')), '1');
}));

test('bench and oven each have a distinct sound, and mute stops tones', () => using({}, async (c,p) => {
  const result = await p.evaluate(async () => {
    const { Audio } = await import('/audio.js'); const a = new Audio();
    const pitches=[]; const param={ setValueAtTime(){}, exponentialRampToValueAtTime(){} };
    a.ctx={ state:'running', currentTime:0, createOscillator(){ return { frequency:{setValueAtTime(n){ pitches.push(n); }}, connect(node){ return node; }, start(){}, stop(){} }; }, createGain(){ return { gain:param, connect(){} }; } };
    a.effects={}; a.place='autumn'; a.muted=false;
    a.special({e:'made',at:'benchA'}); a.special({e:'made',at:'oven'}); a.special({e:'made',at:'press'});
    const before=[...pitches]; a.muted=true; a.last={};
    a.special({e:'made',at:'benchA'}); a.special({e:'made',at:'oven'});
    return { before, after:pitches };
  });
  assert.deepEqual(result.before, [220,1047,2094]);
  assert.deepEqual(result.after, result.before);
}));

test('news of the farm is told once and not after a visit', () => using({ welcomeState: () => { const S=beach(); delete S.unlocked.castle; S.guests=[]; return S; } }, async (c,p) => {
  await p.evaluate(() => { localStorage.setItem('guideDone:summer','1'); localStorage.setItem('upgradesSeen','1'); for (const k of ['vendor','freezer','acaiBar','chairs','truck','net','jaguar','savings']) localStorage.setItem(`guideNote:summer:${k}`,'1'); });
  await c.join(); await until(async () => !await visible(p, '#arrival'), 'arrival');
  c.state.unlocked.castle=true; c.state.done=true; c.state.doneIn.push('summer'); c.snap();
  await until(async () => await read(p, '#guideText') === 'A fazenda abriu!', 'farm news');
  await p.locator('#room').click();
  assert.equal(await p.evaluate(() => localStorage.getItem('farmSeen')), '1');
  await p.locator('#roomClose').click();
  await until(async () => await read(p, '#guideText') !== 'A fazenda abriu!', 'news read');
  await p.reload(); await c.join(); await wait(200);
  assert.notEqual(await read(p, '#guideText'), 'A fazenda abriu!');
}));

test('autumn tags and invitation use the farm picture and words', () => using({ publicMode:true }, async (c,p) => {
  const room={ id:'abcdefghijklmnop', name:'Spring das Uvas', place:'autumn', players:0, places:4 };
  c.setRooms([room]);
  await p.goto(new URL(`/?room=${room.id}`, p.url()).href);
  await until(async () => (await read(p, '#inviteText')).includes(room.name), 'invitation');
  assert.equal(await read(p, '.intro'), 'Cuidem juntos de uma fazenda.');
  assert.match(await p.locator('#play').getAttribute('data-place-label'), /Outono/);
  await p.goto(new URL('/', p.url()).href);
  await p.evaluate(r => { localStorage.setItem('kept','1'); localStorage.setItem('myRooms', JSON.stringify([r])); }, room);
  await p.reload();
  await until(async () => await p.locator('.public-room-row .place-tag[data-place=autumn] svg').count() === 1, 'farm tag');
  assert.match(await read(p, '.public-room-row .place-tag'), /Outono/);
}));

test('a phone that already entered the farm is not told it opened', () => using({ welcomeState:autumn }, async (c,p) => {
  await c.join(); await until(() => p.evaluate(() => localStorage.getItem('farmSeen') === '1'), 'visited');
  const players=c.state.players, S=beach();
  S.players=players; S.guests=[]; S.done=true; S.doneIn=['spring','summer'];
  c.state=S; c.snap([{e:'arrive', place:'summer'}]);
  await until(() => p.evaluate(() => window.worldTrace.view.place === 'summer' && document.querySelector('#arrival').hidden), 'back on beach');
  assert.notEqual(await read(p, '#guideText'), 'A fazenda abriu!');
}));

test('farm ambience is softer than waves and uses a different filter', () => using({}, async (c,p) => {
  const stats = await p.evaluate(async () => {
    const { Audio } = await import('/audio.js');
    const make = place => {
      const gain=[], filters=[], buffers=[];
      const link = () => ({ connect(node) { return node; } });
      const ctx={sampleRate:100, destination:{}, createGain(){const node={...link(), gain:{value:0}}; gain.push(node); return node;}, createBuffer(_ch,n){const data=new Float32Array(n); const b={duration:n/100,getChannelData(){return data;}}; buffers.push(b); return b;}, createBufferSource(){return {...link(),start(){},stop(){}};}, createBiquadFilter(){const f={...link(),frequency:{value:0}}; filters.push(f); return f;}};
      const a=new Audio(); a.ctx=ctx; a.place=place; a.startAmbience(); clearInterval(a.springs);
      return { gain:gain[1].gain.value, filter:filters[0].frequency.value, duration:buffers[0].duration };
    };
    return { beach:make('summer'), farm:make('autumn') };
  });
  assert.ok(stats.farm.gain > 0 && stats.farm.gain < stats.beach.gain);
  assert.notEqual(stats.farm.filter, stats.beach.filter);
  assert.equal(stats.farm.duration, 13);
}));

test('creating at the farm sends the chosen place', () => using({ publicMode:true }, async (c,p) => {
  await p.getByRole('radio', { name:'Nível 3 · Outono, Difícil' }).click();
  await p.locator('#play').click();
  await until(() => c.httpLog.some(x => x.url === '/api/rooms' && x.method === 'POST'), 'created');
  const body=JSON.parse(c.httpLog.find(x => x.url === '/api/rooms' && x.method === 'POST').body);
  assert.equal(body.place, 'autumn');
}));
