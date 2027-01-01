import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { setup, pointer } from './ui-helpers.js';
import { early, beach, autumn as realAutumn } from './fixtures.js';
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

test('farm guide, absent pizza state, and its ending with a hat', () => using({ welcomeState: autumn }, async (c, p) => {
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
  c.state.piles.tubA = 5; c.snap([{ e:'serve', pid:me(c).id }]); await guide('Pegue as moedas'); await arrowAt(PLACES.autumn.stations.tubA.pile);
  c.snap([{ e:'collect', pid:me(c).id }]);
  await until(() => p.evaluate(() => localStorage.getItem('guideDone:autumn') === '1'), 'guide done');
  c.state.guests = [{ id:'g', st:'sit', want:null, x:0, z:0, pool:'tableA', seat:0, kind:'sheep', ry:0, mood:1 }];
  delete c.state.benches; delete c.state.ovens;
  c.state.unlocked.forno = true; c.state.done = true; c.state.doneIn.push('autumn'); c.snap([{ e:'done' }]);
  await until(() => visible(p, '#celebration'), 'farm celebration');
  assert.equal(await read(p, '#celebrationTitle'), 'Que fazenda aconchegante!');
  assert.equal(await read(p, '#celebrationText'), 'O forno-capivara está aceso. Pizza para todos!');
  assert.equal(await visible(p, '#celebrationPrize'), true);
  await p.setViewportSize({width:320,height:568});
  await wait(650);
  const prize = await p.locator('#celebrationPrize').boundingBox();
  assert.ok(prize && prize.x >= 0 && prize.y >= 0 && prize.x + prize.width <= 320 && prize.y + prize.height <= 568);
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

test('unrelated autumn actions teach in any order and let kitchen hints through', () => using({ welcomeState: autumn }, async (c,p) => {
  await c.join(); await until(async () => !await visible(p, '#arrival'), 'arrival');
  Object.assign(c.state.unlocked, {pinhao:true,pizza:true});
  c.snap([{e:'serve',pid:me(c).id,item:'pinhaoQuente'}, {e:'collect',pid:me(c).id,amount:5}]);
  await until(async () => (await read(p, '#toast')).includes('pinhão'), 'early kitchen hint');
  assert.equal(await p.evaluate(() => localStorage.getItem('guideDone:autumn')), null);
  c.snap([{e:'put',pid:me(c).id,to:'benchA',item:'massa'}]);
  c.snap([{e:'pick',pid:me(c).id,src:'dairy',item:'mussarela'}]);
  await until(() => p.evaluate(() => localStorage.getItem('guideDone:autumn') === '1'), 'all lessons known');
}));

test('a kitchen hint can appear after 40 seconds without learned steps', () => using({welcomeState:autumn}, async (c,p) => {
  await c.join(); await until(async () => !await visible(p, '#arrival'), 'arrival');
  const S=structuredClone(c.state); S.unlocked.pizza=true;
  const note=await p.evaluate(async S => {
    const { HUD }=await import('/hud.js'); const h=new HUD(()=>{}, {muted:true});
    h.setPlace(S,'another'); h.guideStarted=performance.now()-40001;
    document.querySelector('#toast').textContent=''; h.updateNotes(S);
    return document.querySelector('#toast').textContent;
  }, S);
  assert.equal(note, 'Traga o que falta para montar a pizza');
}));

test('coin guide points to the nearest nonempty pile in every season', () => using({}, async (c,p) => {
  await c.join();
  for (const [id, make] of [['spring',early], ['summer',beach], ['autumn',autumn]]) {
    const S=make(); S.place=id; const pools=Object.entries(PLACES[id].stations).filter(([,s])=>s.type==='pool');
    const [first,second]=pools; S.piles={[first[0]]:7,[second[0]]:3};
    const player=Object.values(S.players)[0]; Object.assign(player, second[1].pile, {carry:[]});
    const result=await p.evaluate(async ({S,player}) => {
      const {HUD}=await import('/hud.js'); const h=new HUD(()=>{}, {muted:true}); h.setPlace(S,'pile-test');
      h.guideDone=false; h.guideInitialized=true; h.progress.step=h.starter ? 4 : 3;
      h.progress.learned={pick:true,put:true,serve:true};
      const world={screenOf:(x,y,z)=>({x:187.5+x*17,y:333.5+z*13,visible:true})};
      h.updateGuide(S,player,world,false);
      const arrow=document.querySelector('#guideArrow'); const at=parseFloat(arrow.style.left); const hidden=arrow.hidden;
      for(const id of Object.keys(S.piles)) S.piles[id]=0;
      h.updateGuide(S,player,world,false);
      return {at, hidden, empty:arrow.hidden};
    }, {S,player});
    const expected=Math.max(30,Math.min(345,187.5+second[1].pile.x*17));
    assert.equal(result.hidden,false,id); assert.ok(Math.abs(result.at-expected)<1,id); assert.equal(result.empty,true,id);
  }
}));

test('farm savings piece has its own message', () => using({welcomeState:autumn}, async (c,p) => {
  await c.join(); c.snap([{e:'piece',id:'forno'}]);
  await until(async () => await read(p,'#toast') === 'O forno-capivara ganhou mais um pedaço!', 'piece message');
}));

test('reload muted starts each ambience silent, then unmuting restores it', () => using({}, async (c,p) => {
  const values=await p.evaluate(async () => {
    const {Audio}=await import('/audio.js'); const results=[];
    const saved=window.AudioContext;
    window.AudioContext=class {
      constructor(){this.state='running'; this.sampleRate=100; this.destination={};}
      createGain(){return {gain:{value:0},connect(node){return node;}};}
      createBuffer(_,n){const data=new Float32Array(n);return {getChannelData(){return data;}};}
      createBufferSource(){return {connect(node){return node;}, start(){},stop(){}};}
      createBiquadFilter(){return {frequency:{value:0},connect(node){return node;}};}
      suspend(){this.state='suspended';return Promise.resolve();}
      resume(){this.state='running';return Promise.resolve();}
    };
    for(const place of ['spring','summer','autumn']) {
      localStorage.setItem('muted','1'); const a=new Audio(); a.place=place; a.unlock();
      const before=a.ambienceGain.gain.value; a.toggle(); const after=a.ambienceGain.gain.value;
      clearInterval(a.springs); results.push([before,after]);
    }
    window.AudioContext=saved; return results;
  });
  for(const [before,after] of values) { assert.equal(before,0); assert.ok(after>0); }
}));

test('help history keeps prize places separately and drops owned or prize-free ones', () => using({}, async (c,p) => {
  const result=await p.evaluate(async () => {
    const {PLACES}=await import('/shared/config.js'); const {pendingHelpedIn,pack}=await import('/keep.js');
    const {Closet}=await import('/closet.js');
    const ids=Array.from({length:6},(_,i)=>`room${i}`);
    const mix=[...ids.map(id=>`summer:${id}`),...ids.map(id=>`autumn:${id}`)];
    const old=PLACES.autumn.prize; delete PLACES.autumn.prize;
    const before=pendingHelpedIn(mix,[],4);
    localStorage.setItem('closet',JSON.stringify({owned:[],helpedIn:mix}));
    const closet=new Closet(); closet.collect([{n:'new',amount:1,open:1,place:'autumn'}],'farm','autumn');
    const after=JSON.parse(localStorage.getItem('closet')).helpedIn;
    closet.collect([{n:'again',amount:1,open:1,place:'summer'}],'room0','summer');
    const revisited=JSON.parse(localStorage.getItem('closet')).helpedIn;
    PLACES.autumn.prize='futureHat';
    const both=pendingHelpedIn(mix,[],4); const owned=pendingHelpedIn(mix,['sandcastle'],4);
    localStorage.setItem('closet',JSON.stringify({owned:[],helpedIn:mix}));
    const copy=pack();
    const {CLOTHES}=await import('/shared/wardrobe.js');
    const longIds=Array.from({length:8},(_,i)=>`abcdefghijklmn0${i}`);
    localStorage.setItem('id','f'.repeat(32)); localStorage.setItem('name','Maria Eduard'); localStorage.setItem('color','rose');
    localStorage.setItem('myRooms',JSON.stringify(longIds.map(id=>({id}))));
    localStorage.setItem('closet',JSON.stringify({shells:1000000,owned:Object.keys(CLOTHES).filter(id=>CLOTHES[id].price!==0 && id!=='sandcastle'),look:{hat:'beach',shirt:'float',shoes:'petals'},helped:longIds,helpedIn:longIds.flatMap(id=>[`summer:${id}`,`autumn:${id}`])}));
    const fullCopy=pack(); PLACES.autumn.prize=old;
    return {before,after,revisited,both,owned,copy,fullCopy};
  });
  assert.deepEqual(result.before,['summer:room2','summer:room3','summer:room4','summer:room5']);
  assert.deepEqual(result.after,['summer:room0','summer:room1',...result.before]);
  assert.equal(result.revisited.at(-1),'summer:room0');
  assert.deepEqual(result.both,[...result.before,'autumn:room2','autumn:room3','autumn:room4','autumn:room5']);
  assert.deepEqual(result.owned,['autumn:room2','autumn:room3','autumn:room4','autumn:room5']);
  for (const data of [result.copy,result.fullCopy]) {
    assert.ok(data.length<=900); const copy=JSON.parse(Buffer.from(data,'base64url'));
    assert.ok(copy.i.some(x=>x.startsWith('summer:')) && copy.i.some(x=>x.startsWith('autumn:')));
  }
}));

test('three season names fit their cards at 568x320', async () => {
  for (const publicMode of [false,true]) await using({publicMode,viewport:{width:568,height:320}}, async (c,p) => {
    if (!publicMode) await p.locator('#newRoom').click();
    const bad=await p.locator('.season:visible .season-name').evaluateAll(es=>es.filter(e=>{const a=e.getBoundingClientRect(),b=e.closest('.season').getBoundingClientRect();return a.left<b.left || a.right>b.right;}).map(e=>e.textContent));
    assert.deepEqual(bad,[]);
    await picture(p,publicMode?'public-568x320':'home-568x320');
  });
});

test('the real autumn world can show its guide and savings message', () => using({stubWorld:false, welcomeState:realAutumn}, async (c,p) => {
  await c.join();
  await until(async () => !await visible(p,'#arrival') && await visible(p,'#guide'), 'real world');
  c.snap([{e:'piece',id:'forno'}]);
  await until(async () => (await read(p,'#toast')).includes('forno-capivara'), 'real world piece');
  await picture(p,'real-world');
}));

test('movement and a purchase also count as two learned lessons for early hints', () => using({welcomeState:autumn}, async (c,p) => {
  await c.join(); await until(async () => !await visible(p,'#arrival'), 'arrival');
  Object.assign(c.state.unlocked,{pizza:true});
  await pointer(p,'pointerdown',180,350); await pointer(p,'pointermove',220,350);
  await until(async () => (await read(p,'#guideText')).includes('parreira'), 'movement learned');
  await pointer(p,'pointerup',220,350);
  c.snap([{e:'pour',id:'vine2',pid:me(c).id}]);
  await until(async () => await read(p,'#toast') === 'Traga o que falta para montar a pizza', 'two lessons');
  assert.equal(await p.evaluate(() => localStorage.getItem('guideDone:autumn')),null);
}));

test('helping many farms cannot evict beach history from the safety copy', () => using({welcomeState:() => ({...early(),place:'spring',doneIn:['spring','summer'],done:true,unlocked:{statue:true},trip:null})}, async (c,p) => {
  const copy=await p.evaluate(async () => {
    const {Closet}=await import('/closet.js'); const {pack}=await import('/keep.js');
    localStorage.setItem('id','f'.repeat(32)); localStorage.setItem('name','Ana');
    localStorage.setItem('closet',JSON.stringify({shells:0,owned:[],helped:[],helpedIn:['summer:first']}));
    const closet=new Closet();
    for(let i=0;i<8;i++) closet.collect([{n:`p${i}`,amount:1,open:1,place:'autumn'}],`farm${i}`,'autumn');
    return pack();
  });
  assert.ok(copy.length<=900); assert.deepEqual(JSON.parse(Buffer.from(copy,'base64url')).i,['summer:first',...['farm4','farm5','farm6','farm7'].map(id=>`autumn:${id}`)]);
  c.kept=copy; await p.evaluate(()=>localStorage.clear()); await p.reload(); await c.join();
  await until(async () => p.evaluate(()=>JSON.parse(localStorage.getItem('closet')||'{}').owned?.includes('sandcastle')), 'restored hat');
}));

test("cart marker follows all four edges without covering controls", () => using({ welcomeState:autumn }, async (c,p) => {
  await c.join(); await until(async () => !await visible(p,"#arrival"), "arrived");
  await p.evaluate(async S => {
    const { HUD } = await import("/hud.js");
    window.markerHud = new HUD(()=>{}, {muted:true}); markerHud.setPlace(S,"marker");
  }, c.state);
  for (const [width,height] of [[390,844],[320,568],[844,390]]) {
    await p.setViewportSize({width,height});
    for (const [edge,x,y] of [["left",-100,height/2],["right",width+100,height/2],["top",width/2,-100],["bottom",width/2,height+100]]) {
      await p.evaluate(({x,y,S}) => { S.feasts={festa:{st:"order",x:0}}; markerHud.updateCartMarker(S,{screenOf:()=>({x,y,visible:true})}); }, {x,y,S:c.state});
      const marker=p.locator(".cart-marker").last(); assert.equal(await marker.isVisible(),true);
      const box=await marker.boundingBox();
      const tip=await p.evaluate(()=>{const at=[...document.querySelectorAll(".cart-marker")].at(-1),m=at.getBoundingClientRect(),d=at.querySelector(".cart-direction").getBoundingClientRect();return [d.x+d.width/2-m.x-m.width/2,d.y+d.height/2-m.y-m.height/2];});
      assert.ok({left:-tip[0],right:tip[0],top:-tip[1],bottom:tip[1]}[edge]>12, `${edge}: the arrow is on the side it points to ${tip}`);
      assert.ok(box.x>=0 && box.y>=0 && box.x+box.width<=width && box.y+box.height<=height, JSON.stringify(box));
      for (const control of await p.locator("#game button:visible, #game .wallet:visible").all()) {
        const b=await control.boundingBox();
        assert.ok(!b || box.x+box.width<=b.x || b.x+b.width<=box.x || box.y+box.height<=b.y || b.y+b.height<=box.y, `${edge} overlaps ${await control.getAttribute("id")}`);
      }
      await picture(p,`marker-${width}x${height}-${edge}`);
    }
  }
  assert.equal(await p.locator(".cart-marker").last().getAttribute("aria-hidden"),"true");
  assert.equal(await p.locator(".cart-marker").last().locator("svg").count(),1);
  for (const st of ["away","bake","eat","order"]) {
    await p.evaluate(({S,st})=>{S.feasts={festa:{st,x:0}};markerHud.updateCartMarker(S,{screenOf:()=>({x:50,y:50,visible:true})});},{S:c.state,st});
    assert.equal(await p.locator(".cart-marker").last().isVisible(),false);
  }
  await p.evaluate(S=>markerHud.updateCartMarker(S,{screenOf:()=>({x:-100,y:0,visible:true})}),c.state);
  assert.equal(await p.locator(".cart-marker").last().isVisible(),false);
}));

test("new farm hints wait for news, put the cart first, and are read once", () => using({welcomeState:autumn, viewport:{width:320,height:568}}, async (c,p) => {
  await p.addInitScript(() => { const later=window.setTimeout; window.setTimeout=(fn,ms,...args)=>later(fn,ms===5000?650:ms===3000?350:ms,...args); });
  await p.evaluate(()=>{localStorage.setItem("guideDone:autumn","1"); for(const n of ["pot","bench","oven","table","bed","savings"]) localStorage.setItem(`guideNote:autumn:${n}`,"1");});
  await p.reload(); await c.join(); await until(async()=>!await visible(p,"#arrival"),"arrived");
  Object.assign(c.state.unlocked,{festa:true,banana:true,calabresa:true,burrinho:true});
  c.state.feasts={festa:{st:"toOven",x:0,need:{},has:{},p:0,left:0}};
  c.snap([{e:"bell",id:"festa"}]);
  await until(async()=>await read(p,"#toast")==="O sino tocou: pizza gigante!","bell toast");
  const entries=[["cart","Andem ao lado do carrinho!"],["longTable","Quando o sino tocar, levem os ingredientes ao carrinho!"],["bananaTree","Banana com canela! Pegue as bananas no pé"],["smokehouse","Calabresa e cebola fazem uma pizza caprichada"],["burrinho","O burrinho chegou! Ele ajuda a levar o carrinho"]];
  for (const [key,message] of entries) {
    await until(async()=>await read(p,"#toast")===message,key,15000);
    const toast=await p.locator("#toast").boundingBox(), wallet=await p.locator(".wallet").boundingBox();
    assert.ok(toast.x>=0 && toast.x+toast.width<=320 && toast.y>=wallet.y+wallet.height);
    for (const b of await p.locator("#game button:visible").all()) {const r=await b.boundingBox(); assert.ok(!r || toast.y+toast.height<=r.y || r.y+r.height<=toast.y || toast.x+toast.width<=r.x || r.x+r.width<=toast.x);}
    await picture(p,`hint-${key}-320`);
    await until(()=>p.evaluate(k=>localStorage.getItem(`guideNote:autumn:${k}`)==="1",key),`${key} stored`);
  }
  c.snap([{e:"feast",id:"festa",amount:100}]); await until(async()=>await read(p,"#toast")==="Pizza gigante! Todos felizes!","feast toast");
  await p.reload(); await c.join(); await wait(1000);
  assert.ok(!entries.some(([,message])=>message===""));
  assert.ok(!entries.map(([,message])=>message).includes(await read(p,"#toast")),"already read");
}));

test("farm bell, rolling wheels, feast and oven use distinct quiet and loud sounds", () => using({}, async (c,p) => {
  const result=await p.evaluate(async()=>{
    const {Audio}=await import("/audio.js"), a=new Audio(), tones=[];
    const effect=()=>({connect(){},disconnect(){}});
    a.ctx={state:"running",destination:{},createGain:effect,suspend(){this.state="suspended";return Promise.resolve();},resume(){this.state="running";return Promise.resolve();}};
    a.effects=effect(); a.place="autumn"; a.muted=false; a.tone=(...args)=>tones.push(args);
    a.special({e:"bell",id:"festa"}); const bell=tones.splice(0);
    a.special({e:"made",at:"oven"}); const oven=tones.splice(0);
    a.special({e:"made",at:"festa"}); const giant=tones.splice(0);
    a.special({e:"feast",id:"festa"}); const feast=tones.splice(0);
    const S={feasts:{festa:{st:"toOven",x:0}}}, near={x:0,z:0};
    a.nearCart(S,near,0); S.feasts.festa.x=.1; a.nearCart(S,near,100);
    S.feasts.festa.x=.2; a.nearCart(S,near,300); S.feasts.festa.x=.3; a.nearCart(S,near,600);
    S.feasts.festa.x=.4; a.nearCart(S,{x:100,z:0},1200);
    S.feasts.festa.st="bake"; S.feasts.festa.x=.5; a.nearCart(S,near,1800);
    const wheels=tones.splice(0); a.toggle(); a.last={}; a.special({e:"bell"});
    S.feasts.festa.st="toTable"; a.nearCart(S,near,2000); S.feasts.festa.x=.6; a.nearCart(S,near,2600);
    const muted=tones.splice(0);
    return {bell,oven,giant,feast,wheels,muted};
  });
  assert.equal(result.bell.length,6); assert.deepEqual([...new Set(result.bell.map(t=>t[3]))],[0,.28,.56]);
  assert.equal(Math.max(...result.bell.map(t=>t[2])),.055);
  assert.deepEqual(result.oven.map(t=>t[0]),[1047,2094]); assert.ok(result.giant[0][2]>result.oven[0][2]);
  assert.equal(result.feast.length,3); assert.equal(result.wheels.length,2); assert.ok(result.wheels.every(t=>t[2]<.01));
  assert.deepEqual(result.muted,[]);
}));

test("farm dance schedules its own soft accordion and is cancelled on mute and journey", () => using({}, async (c,p) => {
  const result=await p.evaluate(async()=>{
    const {Audio}=await import("/audio.js"), a=new Audio(), scheduled=[], cleared=[], notes=[];
    const oldSet=window.setTimeout, oldClear=window.clearTimeout;
    const effect=()=>({connect(){},disconnect(){}});
    a.ctx={state:"running",destination:{},createGain:effect,suspend(){this.state="suspended";return Promise.resolve();},resume(){this.state="running";return Promise.resolve();}};
    a.effects=effect(); a.place="autumn"; a.muted=false; a.accordion=(...args)=>notes.push(args);
    try {
      window.setTimeout=(fn,ms)=>{const id=scheduled.length+1; scheduled.push({id,fn,ms});return id;};
      window.clearTimeout=id=>cleared.push(id);
      a.special({e:"done"}); const first=scheduled.slice(); first[0].fn();
      const duration=Math.max(...first.map(t=>t.ms)); const count=first.length;
      a.toggle(); const cancelledByMute=first.every(t=>cleared.includes(t.id));
      a.toggle(); a.last={}; scheduled.length=0; cleared.length=0;
      a.special({e:"done"}); const second=scheduled.slice(); a.tone=()=>{}; a.events([{e:"trip"}],"p1");
      const cancelledByTrip=second.every(t=>cleared.includes(t.id));
      return {duration,count,notes,cancelledByMute,cancelledByTrip};
    } finally {window.setTimeout=oldSet;window.clearTimeout=oldClear;}
  });
  assert.ok(result.duration>=13000 && result.duration<=14000); assert.ok(result.count>=40);
  assert.ok(result.notes.length>=3 && result.notes.every(n=>n[2]<.01));
  assert.equal(result.cancelledByMute,true); assert.equal(result.cancelledByTrip,true);
}));

test("farm card waits eight seconds, can be opened by touch, and cancels on a trip", () => using({welcomeState:autumn}, async (c,p) => {
  await c.join(); await until(async()=>!await visible(p,"#arrival"),"arrived");
  c.state.unlocked.forno=true; c.state.done=true; c.state.doneIn.push("autumn"); c.snap([{e:"done"}]);
  await wait(1200); assert.equal(await visible(p,"#celebration"),false,"the view stays free");
  await until(()=>visible(p,"#celebration"),"after eight seconds",9000);
  assert.match(await read(p,"#celebrationPrize"),/Vocês ganharam o Chapéu de pizza!/);
  await wait(650); await picture(p,"ending-eight-seconds");
  await p.evaluate(()=>localStorage.removeItem("celebratedPlace:autumn:first")); await p.reload(); await c.join();
  await until(async()=>!await visible(p,"#arrival"),"arrived again"); c.snap([{e:"done"}]);
  await wait(300); assert.equal(await visible(p,"#celebration"),false);
  await p.mouse.click(180,300); await wait(200); assert.equal(await visible(p,"#celebration"),false,"who walks on still sees the show");
  await wait(3800); await p.mouse.click(180,300); await until(()=>visible(p,"#celebration"),"tap opens card",1500);
  await p.evaluate(()=>localStorage.removeItem("celebratedPlace:autumn:first")); await p.reload(); await c.join();
  await until(async()=>!await visible(p,"#arrival"),"arrived third time"); c.snap([{e:"done"}]); await wait(300);
  c.state.trip={to:"summer",by:me(c).id,left:8}; c.snap([{e:"trip",pid:me(c).id,to:"summer"}]);
  await wait(500); await p.mouse.click(180,300); await wait(200);
  assert.equal(await visible(p,"#celebration"),false,"no pending card after the trip");
}));

test("accordion voices are detuned saws through a low pass with a soft swell", () => using({}, async (c,p) => {
  const result=await p.evaluate(async()=>{
    const {Audio}=await import("/audio.js"), a=new Audio(), oscillators=[], filters=[], ramps=[];
    const param={setValueAtTime(v,t){ramps.push(["set",v,t]);},exponentialRampToValueAtTime(v,t){ramps.push(["ramp",v,t]);}};
    const link=()=>({connect(n){return n;}});
    a.ctx={state:"running",currentTime:1,createBiquadFilter(){const n={...link(),frequency:{value:0}};filters.push(n);return n;},createGain(){return {...link(),gain:param};},createOscillator(){const n={...link(),frequency:{setValueAtTime(v){n.pitch=v;}},start(){},stop(){}};oscillators.push(n);return n;}};
    a.effects={};a.muted=false;a.accordion(440,.4,.003);
    return {oscillators:oscillators.map(o=>({type:o.type,pitch:o.pitch})),filters:filters.map(f=>({type:f.type,frequency:f.frequency.value})),ramps};
  });
  assert.equal(result.oscillators.length,2); assert.ok(result.oscillators.every(o=>o.type==="sawtooth"));
  assert.ok(result.oscillators[0].pitch<440 && result.oscillators[1].pitch>440);
  assert.deepEqual(result.filters,[{type:"lowpass",frequency:1450}]); assert.ok(result.ramps.some(r=>r[0]==="ramp" && r[1]===.003 && r[2]>1));
}));

const shellSizes = [[390,844], [320,568], [568,320]];
const bellText = "O sino tocou: pizza gigante!";
const unlockText = id => `Novidade: ${PLACES.autumn.unlocks[id].name}`;

test("farm news are announced in order, with time to read and only four ordinary waiting", () => using({ welcomeState:autumn }, async (c,p) => {
  await c.join(); await until(async () => !await visible(p,"#arrival"), "arrived");
  await p.evaluate(() => {
    const live = document.querySelector("#toast[role=status]");
    window.announced = [];
    new MutationObserver(() => announced.push({ text:live.textContent, at:performance.now() })).observe(live, { childList:true });
  });
  Object.assign(c.state.unlocked, { vine2:true, tubB:true });
  c.snap([{e:"bell"}, {e:"unlock",id:"vine2"}, {e:"bell"}]);
  await until(async () => await read(p,"#toast") === bellText, "bell before the unlock", 3000);
  c.snap([{e:"unlock",id:"tubB"}, {e:"piece"}, {e:"join",name:"Leo"}]); // four waiting
  c.snap([{e:"leave",name:"Lia"}, {e:"feast"}, {e:"unlock",id:"vine2"}]); // piece and Leo are older
  const expected = [bellText, unlockText("vine2"), unlockText("tubB"), "Lia saiu", "Pizza gigante! Todos felizes!"];
  await until(() => p.evaluate(last => announced.some(a => a.text === last) && announced.at(-1).text === "", expected.at(-1)), "all queued news read", 16000);
  const list = await p.evaluate(() => announced);
  assert.deepEqual(list.filter(a => a.text).map(a => a.text), expected, "the live region got every retained message once");
  for (const [i, item] of list.entries()) if (item.text) {
    const duration = list[i + 1].at - item.at;
    assert.ok(duration >= (item.text === expected.at(-1) ? 3400 : 1900), `${item.text}: ${duration} ms`);
  }
}));

test("a farm hint cut short comes back after the news; travel and changing place flush queued news", () => using({ welcomeState:autumn }, async (c,p) => {
  // Keep each message on screen for several frames, with no real wait for the full reading time.
  await p.addInitScript(() => { const later = window.setTimeout; window.setTimeout = (fn, ms, ...args) => later(fn, ms >= 1800 && ms <= 5000 ? 200 : ms, ...args); });
  await p.reload();
  await p.evaluate(() => localStorage.setItem("guideDone:autumn", "1"));
  await c.join(); await until(async () => !await visible(p,"#arrival"), "arrived");
  const result = await p.evaluate(async S => {
    const {HUD} = await import("/hud.js"), h = new HUD(() => {}, {muted:true});
    const live = document.querySelector("#toast"), pid = Object.keys(S.players)[0];
    h.setPlace(S,"test");
    S.feasts = { festa:{st:"toOven", x:0} };
    h.updateNotes(S); const note = live.textContent;
    S.feasts.festa.st = "bake";
    h.events([{e:"unlock",id:"vine2"}, {e:"unlock",id:"tubB"}, {e:"piece"}], S, pid);
    const messages = [live.textContent];
    const observer = new MutationObserver(() => { if (live.textContent) messages.push(live.textContent); });
    observer.observe(live, {childList:true});
    await new Promise(resolve => setTimeout(resolve, 700));
    const unread = localStorage.getItem("guideNote:autumn:cart");
    h.updateNotes(S); const arrived = live.textContent; // the cart is in the oven: nobody has to walk now
    S.feasts.festa.st = "toTable"; h.updateNotes(S); const retried = live.textContent;
    observer.disconnect();
    h.events([{e:"bell"}, {e:"join",name:"Rui"}], S, pid);
    h.toast("Lia preferiu ficar aqui.", true);
    const travel = live.textContent;
    h.events([{e:"join",name:"Duda"}], S, pid);
    await new Promise(resolve => setTimeout(resolve, 300));
    const afterTravel = live.textContent;
    h.events([{e:"bell"}, {e:"piece"}], S, pid);
    h.setPlace(S,"another room");
    await new Promise(resolve => setTimeout(resolve, 300));
    return { note, messages, unread, arrived, retried, travel, afterTravel, final:live.textContent };
  }, c.state);
  assert.deepEqual(result, {
    note:"Andem ao lado do carrinho!", messages:[unlockText("vine2"), unlockText("tubB"), "O forno-capivara ganhou mais um pedaço!"],
    unread:null, arrived:"", retried:"Andem ao lado do carrinho!", travel:"Lia preferiu ficar aqui.", afterTravel:"", final:"",
  });
}));

test("the farm card gives way to every open sheet without taking focus or delaying the hat", () => using({ welcomeState:autumn }, async (c,p) => {
  await p.addInitScript(() => { const later = window.setTimeout; window.setTimeout = (fn, ms, ...args) => later(fn, ms === 8000 ? 1500 : ms, ...args); });
  const sheets = [["closet", "closetSheet", "closetClose"], ["upgrades", "sheet", "close"], ["room", "roomSheet", "roomClose"]];
  for (const [i,[width,height]] of shellSizes.entries()) {
    const [open,sheet,close] = sheets[i];
    await p.setViewportSize({width,height});
    await p.evaluate(() => localStorage.removeItem("celebratedPlace:autumn:first"));
    await p.reload(); await c.join(); await until(async () => !await visible(p,"#arrival"), "arrived");
    c.state.unlocked.forno = true; c.state.done = true; c.state.doneIn.push("autumn"); c.snap([{e:"done"}]);
    await until(() => p.evaluate(() => JSON.parse(localStorage.getItem("closet"))?.owned.includes("pizza")), "hat before the card");
    await until(() => p.evaluate(() => localStorage.getItem("celebratedPlace:autumn:first") === "1"), "ending is already underway");
    assert.equal(await visible(p,"#celebration"), false);
    await p.locator(`#${open}`).click();
    await p.locator(`#${close}`).focus();
    await wait(1650);
    assert.equal(await visible(p,`#${sheet}`), true, sheet);
    assert.equal(await visible(p,"#celebration"), false, sheet);
    assert.equal(await p.evaluate(() => document.activeElement.id), close);
    await picture(p,`shell-ending-waits-${width}x${height}`);
    await p.locator(`#${close}`).click();
    await until(() => visible(p,"#celebration"), `card now that ${sheet} closed`, 500);
    assert.equal(await p.evaluate(() => document.activeElement.id), "keep");
    await wait(550);
    await picture(p,`shell-ending-card-${width}x${height}`);
  }
}));

test("a deleted room or a visitor sent away cancels both the farm card and the playing dance", () => using({ welcomeState:autumn }, async (c,p) => {
  await p.addInitScript(() => { const later = window.setTimeout; window.setTimeout = (fn, ms, ...args) => later(fn, ms === 8000 ? 1200 : ms, ...args); });
  for (const code of ["room", "locked"]) {
    await p.evaluate(() => localStorage.removeItem("celebratedPlace:autumn:first"));
    await p.reload();
    await p.evaluate(async () => {
      const { Audio } = await import("/audio.js"), dance = Audio.prototype.farmDance, play = Audio.prototype.accordion;
      window.accordionNotes = 0;
      Audio.prototype.farmDance = function () { window.playingDance = this; return dance.call(this); };
      Audio.prototype.accordion = function (...args) { accordionNotes++; return play.apply(this, args); };
    });
    await c.join(); await until(async () => !await visible(p,"#arrival"), "arrived");
    c.state.unlocked.forno = true; c.state.done = true; c.state.doneIn.push("autumn"); c.snap([{e:"done"}]);
    await until(() => p.evaluate(() => window.accordionNotes > 0 && localStorage.getItem("celebratedPlace:autumn:first") === "1"), "playing with card pending");
    if (code === "locked") {
      await p.locator("#upgrades").click();
      await wait(1300); // also cancel a card that was already due but is waiting for a sheet
    }
    c.socket.send(JSON.stringify({t:"err", code}));
    await until(() => visible(p,"#start"), "back at the start");
    const count = await p.evaluate(() => accordionNotes);
    assert.equal(await p.evaluate(() => playingDance.later.length), 0);
    await wait(1400);
    assert.equal(await visible(p,"#celebration"), false);
    assert.equal(await p.evaluate(() => accordionNotes), count, "no more notes on the start screen");
    assert.equal(await p.evaluate(() => document.activeElement.id === "keep"), false);
  }
}));

test("hiding the page drops scheduled bell strokes, dance notes and fireworks but keeps the ambience", () => using({}, async (c,p) => {
  const result = await p.evaluate(async () => {
    const { Audio } = await import("/audio.js"), a = new Audio();
    let hidden = false, suspended = 0, resumed = 0, id = 0;
    Object.defineProperty(document, "hidden", {configurable:true, get:() => hidden});
    const later = window.setTimeout, clear = window.clearTimeout, pending = new Map(), tails = [];
    const makeBus = () => ({connected:true, connect(){}, disconnect(){this.connected = false;}});
    const param = {value:0, setValueAtTime(){}, exponentialRampToValueAtTime(){}};
    const source = () => ({connect(n){return n;}, frequency:param, start(at){tails.push(at);}, stop(){}});
    const ambience = {bus:{value:.006}};
    a.ctx = {
      state:"running", currentTime:1, sampleRate:8, destination:{},
      suspend(){suspended++; this.state = "suspended"; return Promise.resolve();},
      resume(){resumed++; this.state = "running"; return Promise.resolve();},
      createGain(){return Object.assign(makeBus(), {gain:param});}, createOscillator:source, createBufferSource:source,
      createBiquadFilter(){return {connect(n){return n;}, frequency:param};}, createBuffer(){return {getChannelData(){return new Float32Array(8);}};},
    };
    a.muted = false; a.noise = ambience; a.ambienceGain = ambience.bus;
    try {
      window.setTimeout = (fn, ms) => { pending.set(++id, {fn, ms}); return id; };
      window.clearTimeout = id => pending.delete(id);
      return ["autumn", "summer"].map(place => {
        a.effects = makeBus(); a.place = place; const bus = a.effects;
        tails.length = 0;
        if (place === "autumn") a.bell();
        a.special({e:"done"});
        if (place === "summer") pending.values().next().value.fn(); // one rocket has started and queued its sparkle
        const scheduled = pending.size, delayed = tails.some(time => time > a.ctx.currentTime);
        hidden = true; document.dispatchEvent(new Event("visibilitychange"));
        hidden = false; document.dispatchEvent(new Event("visibilitychange"));
        return {scheduled, delayed, pending:pending.size, disconnected:!bus.connected, renewed:a.effects !== bus,
          ambience:a.noise === ambience && a.ambienceGain === ambience.bus, suspended, resumed, playing:a.playing};
      });
    } finally { window.setTimeout = later; window.clearTimeout = clear; delete document.hidden; }
  });
  for (const [i, stats] of result.entries()) {
    assert.ok(stats.scheduled > 0 && stats.delayed, "JS timers and future Web Audio nodes were scheduled");
    assert.deepEqual(stats, {scheduled:stats.scheduled, delayed:true, pending:0, disconnected:true, renewed:true, ambience:true, suspended:i+1, resumed:i+1, playing:true});
  }
}));

const boxesOverlap = (a,b) => a && b && a.x < b.x+b.width && a.x+a.width > b.x && a.y < b.y+b.height && a.y+a.height > b.y;

test("the whole cart arrow dodges moving names and buttons; layout is measured four times a second or on resize", () => using({welcomeState:autumn}, async (c,p) => {
  await c.join(); await until(async () => !await visible(p,"#arrival"), "arrived");
  await p.evaluate(async S => {
    const { HUD } = await import("/hud.js");
    window.cartHUD = new HUD(() => {}, {muted:true}); cartHUD.setPlace(S,"names");
    window.cartState = S; S.feasts = {festa:{st:"order", x:-1}};
  }, c.state);
  const marker = p.locator(".cart-marker").last(), direction = marker.locator(".cart-direction");
  for (const [width,height] of shellSizes) {
    await p.setViewportSize({width,height});
    const stats = await p.evaluate(() => {
      const h = cartHUD, S = cartState;
      const pid = Object.keys(S.players)[0];
      S.players.remote = {...S.players[pid], id:"remote", name:"Amiga da Lia", x:-1, z:0};
      let at = innerHeight / 2, clock = 1200, reads = 0;
      const world = {screenOf:(x, y) => ({x:-100,y: y === 1 ? at : innerHeight / 2, visible:true})};
      const rect = Element.prototype.getBoundingClientRect;
      Object.defineProperty(performance,"now",{configurable:true,value:() => clock});
      try {
        Element.prototype.getBoundingClientRect = function () { reads++; return rect.call(this); };
        h.updateNames(S,pid,world); h.updateCartMarker(S,world);
        const initial = reads;
        for (let n = 1; n < 15; n++) { clock += 16; h.updateCartMarker(S,world); }
        const between = reads;
        clock += 250; h.updateCartMarker(S,world); const refreshed = reads;
        at = parseFloat(h.cartMarker.style.top); // the name moves while the cached measurements are still current
        h.updateNames(S,pid,world); h.updateCartMarker(S,world);
        return {initial, between, refreshed, moved:parseFloat(h.cartMarker.style.top) !== at};
      } finally { Element.prototype.getBoundingClientRect = rect; delete performance.now; }
    });
    assert.ok(stats.initial > 0, "measures on each resize");
    assert.equal(stats.between, stats.initial, "no more obstacle layouts for another 224 ms");
    assert.equal(stats.refreshed, stats.initial * 2, "one more pass after the interval");
    assert.ok(stats.moved, "fresh name position used immediately");
    const name = await p.locator(".player-arrow").last().boundingBox();
    for (const box of [await marker.boundingBox(), await direction.boundingBox()]) assert.ok(box && !boxesOverlap(box,name), `${width}x${height}: no name overlap`);
    await picture(p,`shell-cart-name-${width}x${height}`);
    await p.evaluate(() => {
      const S = cartState; delete S.players.remote;
      const world = {screenOf:() => ({x:innerWidth-45, y:innerHeight+200, visible:true})};
      cartHUD.updateNames(S,Object.keys(S.players)[0],world); cartHUD.updateCartMarker(S,world);
    });
    for (const box of [await marker.boundingBox(), await direction.boundingBox()]) {
      assert.ok(box && box.x >= 0 && box.x+box.width <= width && box.y >= 0 && box.y+box.height <= height);
      for (const control of await p.locator("#game button:visible, #game .wallet:visible").all()) {
        assert.ok(!boxesOverlap(box,await control.boundingBox()), `${width}x${height}: no control overlap`);
      }
    }
    await picture(p,`shell-cart-controls-${width}x${height}`);
  }
}));

test("the toast and first steps stack clear of the wallet and buttons, even on a sideways phone", () => using({welcomeState:realAutumn, stubWorld:false}, async (c,p) => {
  await c.join(); await until(async () => !await visible(p,"#arrival") && await visible(p,"#guide"), "arrived and first steps");
  for (const [width,height] of [...shellSizes, [1280,720]]) {
    await p.setViewportSize({width,height});
    c.snap([{e:"bell",id:"festa"}]);
    await until(async () => await read(p,"#toast") === bellText, "bell toast");
    const guide = await p.locator("#guide").boundingBox(), toast = await p.locator("#toast").boundingBox();
    assert.ok(guide && toast && guide.y+guide.height <= toast.y, `${width}x${height}: non-overlapping stack ${JSON.stringify([guide,toast])}`);
    for (const control of await p.locator("#game button:visible, #game .wallet:visible").all()) {
      const box = await control.boundingBox();
      assert.ok(!boxesOverlap(box,toast) && !boxesOverlap(box,guide), `${width}x${height}: does not cover a control`);
    }
    await picture(p,`shell-toast-guide-${width}x${height}`);
    c.snap([{e:"unlock",id:"vine2"}]);
    await until(async () => await read(p,"#toast") === unlockText("vine2"), "the unlock follows the bell");
    if (width !== 1280) await picture(p,`shell-toast-unlock-${width}x${height}`);
    await until(async () => await read(p,"#toast") === "", "clear for the next picture");
  }
}));
