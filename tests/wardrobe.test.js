// Clothes and shells: the catalogue, who earns when, what the server passes on, and the safety copy (/api/keep).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { registerHooks } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { COLORS, PLACES, SPAWN, STATIONS, UNLOCKS } from '../shared/config.js';
import { AFTER, CLOTHES, DREAM, JOBS, PRIZE, SLOTS, cleanLook, shellsFor } from '../shared/wardrobe.js';
import * as sim from '../shared/sim.js';
import { createGameServer } from '../server/app.js';
import { play } from '../scripts/balance.mjs';
import { connect, enter, make, start as startPublic } from './public-helpers.js';

const { addPlayer, createState, emote, gotShells, removePlayer, serialize, step, view } = sim;
const dt = 1 / 24;
const ids = Object.keys(UNLOCKS);
const all = Object.fromEntries(ids.map((id) => [id, true]));
const { statue, ...others } = all;
const add = (S, id, at = SPAWN) => { addPlayer(S, { id, name: id, color: COLORS[0] }); Object.assign(S.players[id], { x: at.x, z: at.z }); return S.players[id]; };
// What everybody was paid since the last look: {id: [amounts]}; the phones say they have it.
function paid(S) {
  const out = {};
  for (const [id, p] of Object.entries(S.players)) if (p.pay.length) { out[id] = p.pay.map((x) => x.amount); gotShells(S, id, p.pay.map((x) => x.n)); }
  return out;
}
const pileAt = STATIONS.poolA.pile;
// One useful job by somebody who is there: collecting a coin.
function work(S, id, n = 1) {
  emote(S, id, 'heart');
  for (let i = 0; i < n; i++) { Object.assign(S.players[id], { x: pileAt.x, z: pileAt.z }); S.piles.poolA = 1; step(S, dt); }
}
function open(S, id) {
  S.pads[id] = UNLOCKS[id].cost - 1; S.wallet += 1;
  add(S, 'payer', UNLOCKS[id].pad);
  step(S, 1);
  assert.equal(S.unlocked[id], true, id);
  removePlayer(S, 'payer');
  return paid(S);
}

test('the catalogue: something free and four things to buy for every part, one dream, a prize for every place, and a picture of each', async () => {
  for (const slot of SLOTS) {
    const of = Object.values(CLOTHES).filter((c) => c.slot === slot);
    assert.ok(of.some((c) => c.price === 0), slot);
    assert.deepEqual(of.map((c) => c.price).filter((p) => p > 0 && p < 3000), [150, 400, 600, 800], slot);
  }
  assert.deepEqual(Object.keys(CLOTHES).filter((id) => CLOTHES[id].price >= 3000), [DREAM]);
  assert.deepEqual(Object.keys(PLACES).filter((id) => !PLACES[id].prize), []);
  const prizes = Object.values(PLACES).map((place) => place.prize).filter(Boolean);
  assert.equal(prizes[0], PRIZE); assert.deepEqual(Object.keys(CLOTHES).filter((id) => CLOTHES[id].prize), prizes, 'one for every place');
  for (const id of prizes) assert.equal(CLOTHES[id].price, undefined, 'not for sale');
  for (const id in CLOTHES) assert.ok((await fs.stat(new URL(`../client/art/clothes/${id}.png`, import.meta.url))).size > 2000, id);
});

test('pizza hat follows the head and stays within the other hats budget', async () => {
  const hooks = registerHooks({ resolve(id, ctx, next) { const file = id === 'three' ? 'three.min.js' : id.startsWith('three/addons/') ? id.slice(6) : null; return next(file ? new URL(`../client/vendor/${file}`, import.meta.url).href : id, ctx); } });
  let clothes, kit;
  try { [clothes,kit] = await Promise.all([import('../client/world/clothes.js'), import('../client/world/kit.js')]); } finally { hooks.deregister(); }
  const geometry = clothes.clothesGeometry('pizza');
  const heavy = Math.max(...Object.keys(CLOTHES).filter(id => CLOTHES[id].slot === 'hat' && id !== 'pizza').map(id => clothes.clothesGeometry(id).index.count / 3));
  assert.ok(geometry.index.count / 3 <= heavy);
  assert.ok(geometry.attributes.aRig.array.every((v,i) => i % 4 !== 0 || v === kit.BONE.head));
  geometry.computeBoundingBox();
  assert.ok(clothes.HAT_TOP.pizza >= geometry.boundingBox.max.y);
});

test('a look is always complete and known, whatever comes in', () => {
  assert.deepEqual(cleanLook(), { hat: 'orange', shirt: null, shoes: null });
  assert.deepEqual(cleanLook({ hat: null }), { hat: null, shirt: null, shoes: null }, 'no hat on purpose');
  assert.deepEqual(cleanLook({ hat: 'frog', shirt: 'bee', shoes: 'boots', more: 1 }), { hat: 'frog', shirt: 'bee', shoes: 'boots' });
  assert.deepEqual(cleanLook({ hat: 'bee', shirt: '__proto__', shoes: ['boots'] }), { hat: null, shirt: null, shoes: null });
  for (const odd of [null, 7, 'frog', []]) assert.deepEqual(cleanLook(odd), cleanLook());
  assert.deepEqual(cleanLook(JSON.parse('{"__proto__": {"hat": "frog"}}')), cleanLook());
});

test('opening the whole spring pays 2000, from 50 to 200', () => {
  assert.equal(shellsFor(1), 50);
  assert.equal(shellsFor(ids.length), 200);
  assert.equal(ids.reduce((sum, _, i) => sum + shellsFor(i + 1), 0), 2000);
});

test('who did three jobs is paid like everybody else; who did fewer goes on counting', () => {
  const S = createState();
  for (const id of ['fast', 'slow', 'short', 'idle']) add(S, id);
  work(S, 'fast', 9); S.players.fast.x = 0; S.players.fast.z = -4;
  work(S, 'slow', JOBS); S.players.slow.x = 0; S.players.slow.z = -4;
  work(S, 'short', JOBS - 1); S.players.short.x = 0; S.players.short.z = -4;
  assert.deepEqual(open(S, 'tree2'), { fast: [50], slow: [50] });
  assert.deepEqual(['fast', 'slow', 'short', 'idle'].map((id) => S.players[id].jobs), [0, 0, 2, 0]);
  work(S, 'short'); S.players.short.x = 0; S.players.short.z = -4;
  assert.deepEqual(open(S, 'poolB'), { short: [60] });
  assert.deepEqual(open(S, 'juicer'), {}, 'nobody worked, nobody is paid');
});

test('serving, filling a machine and collecting are jobs; picking, throwing away and the helpers’ work are not', () => {
  const S = createState({ unlocked: { tree2: true, poolB: true, juicer: true } });
  const p = add(S, 'p', { x: STATIONS.tree1.x + 1.3, z: STATIONS.tree1.z });
  step(S, 3);
  assert.ok(p.carry.length >= 3); assert.equal(p.jobs, 0);
  Object.assign(p, { x: STATIONS.compost.x + 1.2, z: STATIONS.compost.z }); sim.dropCarry(S, 'p');
  assert.equal(p.carry.length, 0); assert.equal(p.jobs, 0);
  p.carry = ['orange']; Object.assign(p, { x: STATIONS.juicer.x + 1.5, z: STATIONS.juicer.z }); step(S, dt * 2);
  assert.equal(p.jobs, 1, 'filled a machine');
  p.carry = []; S.guests = [{ id: 'g', kind: 'fox', pool: 'poolA', seat: 0, x: STATIONS.poolA.x - 1.5, z: STATIONS.poolA.z, ry: 0, st: 'wait', want: { item: 'orange', qty: 2, got: 0 }, mood: 1 }];
  p.carry = ['orange']; Object.assign(p, { x: STATIONS.poolA.x, z: STATIONS.poolA.z + 2.4 }); p._cool = 0; step(S, dt);
  assert.equal(p.jobs, 2, 'served');
  const team = createState({ unlocked: all }); add(team, 'idle', { x: 7, z: -8 });
  step(team, 200);
  assert.equal(team.players.idle.jobs, 0);
});

test('losing the connection loses neither the jobs done nor a payment that never arrived', () => {
  const S = createState(); add(S, 'p'); work(S, 'p', 2); removePlayer(S, 'p');
  assert.equal(add(S, 'p').jobs, 2);
  work(S, 'p'); Object.assign(S.players.p, { x: 0, z: -4 });
  S.pads.tree2 = UNLOCKS.tree2.cost - 1; S.wallet = 1; add(S, 'payer', UNLOCKS.tree2.pad); step(S, 1);
  const [{ n, amount, open: opened }] = S.players.p.pay;
  assert.deepEqual([amount, opened, S.players.p.jobs], [50, 1, 0]);
  removePlayer(S, 'p'); add(S, 'p');
  assert.deepEqual(S.players.p.pay, [{ n, amount, open: 1, place: 'spring' }], 'still offered');
  gotShells(S, 'p', ['other']); gotShells(S, 'p', 'x'); gotShells(S, 'nobody', [n]);
  assert.equal(S.players.p.pay.length, 1);
  gotShells(S, 'p', [n]);
  assert.deepEqual(view(S).players.p.pay, []);
  removePlayer(S, 'p');
  assert.equal('p' in S._left, false, 'nothing to remember');
  for (let i = 0; i < 500; i++) { add(S, `x${i}`).jobs = 1; removePlayer(S, `x${i}`); }
  assert.ok(Object.keys(S._left).length <= 20 && 'x499' in S._left, 'nothing grows for ever');
  assert.equal('_left' in view(S), false);
  assert.doesNotMatch(JSON.stringify(serialize(S)), /jobs|pay|x499/);
});

test('payments have names of their own, also after a restart', () => {
  const names = [1, 2].map(() => { const S = createState(); add(S, 'p').jobs = JOBS; S.pads.tree2 = UNLOCKS.tree2.cost - 1; S.wallet = 1; add(S, 'payer', UNLOCKS.tree2.pad); step(S, 1); return S.players.p.pay[0].n; });
  assert.notEqual(names[0], names[1]);
});

test('a phone put down where work happens by itself is not paid', () => {
  for (const at of [pileAt, STATIONS.poolB.pile, { x: -5.3, z: -7.8 }, { x: -4.6, z: -4.25 }]) {
    const S = createState({ unlocked: all }); add(S, 'parked', at);
    step(S, 40); S.players.parked.jobs = 0; let done = 0;
    for (let i = 0; i < 600; i++) { step(S, 1); done += S.players.parked.jobs; }
    assert.equal(done, 0, JSON.stringify(at)); assert.deepEqual(paid(S), {});
  }
});

test('after the ending happy guests pay at most once a minute, and only who helps', () => {
  const S = createState({ unlocked: all }); add(S, 'busy', { x: 7, z: -8 }); add(S, 'idle', { x: 7, z: -8 });
  const got = { busy: 0, idle: 0 }, minutes = 10;
  for (let i = 0; i < minutes * 60; i++) {
    if (i % 10) step(S, 1); else work(S, 'busy');
    for (const [id, amounts] of Object.entries(paid(S))) for (const amount of amounts) { assert.equal(amount, AFTER.shells); got[id] += amount; }
  }
  assert.ok(got.busy >= AFTER.shells * (minutes - 2) && got.busy <= AFTER.shells * minutes, `${got.busy} in ${minutes} minutes`);
  assert.equal(got.idle, 0);
});

test('a spring that is loaded, also one a lower price completes, pays nothing by itself', () => {
  const S = createState({ unlocked: others, pads: { statue: UNLOCKS.statue.cost } });
  add(S, 'p').jobs = JOBS; step(S, dt);
  assert.deepEqual(paid(S), {});
  assert.equal(S.players.p.jobs, JOBS);
});

test('practice players who help are paid nearly everything, alone or four together', { timeout: 120000 }, () => {
  for (const count of [1, 4]) {
    const { shells, S } = play({ count, seed: 2 }), sums = Object.fromEntries(Object.keys(S.players).map((id) => [id, 0]));
    for (const { pids, amount } of shells) for (const id of pids) sums[id] += amount;
    for (const sum of Object.values(sums)) assert.ok(sum >= 1850 && sum <= 2000, `${count}: ${JSON.stringify(sums)}`);
  }
});

// ---- Server ------------------------------------------------------------------
const request = (port, method, url, { body, headers = {} } = {}) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, method, path: url, headers }, (res) => {
    let text = ''; res.on('data', (c) => { text += c; }); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, json: JSON.parse(text) }));
  });
  req.on('error', reject); req.end(body);
});
const send = (port, data, headers = {}) => request(port, 'POST', '/api/keep', { body: JSON.stringify({ data }), headers: { 'Content-Type': 'application/json', ...headers } });
async function home(t) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'capy-wear-'));
  const srv = await createGameServer({ port: 0, host: '127.0.0.1', dataDir, sim, logger: () => {} });
  t.after(() => srv.close());
  return { ...srv, dataDir };
}

test('others see what somebody wears, from joining on and after a change; nonsense is left out', async (t) => {
  const { port } = await startPublic(t, { sim });
  const room = await make(port);
  const ana = await enter(port, 'player-ana', room), leo = await connect(port);
  leo.join('player-leo', room, { look: { hat: 'frog', shirt: 'nothing', shoes: 'boots' } });
  const you = (await leo.until((m) => m.t === 'welcome')).you;
  const seen = (look) => ana.until((m) => m.t === 'snap' && m.S.players[you] && JSON.stringify(m.S.players[you].look) === JSON.stringify(look), JSON.stringify(look));
  await seen({ hat: 'frog', shirt: null, shoes: 'boots' });
  leo.send({ t: 'wear', look: { hat: null, shirt: 'bee', shoes: 'hat' } });
  await seen({ hat: null, shirt: 'bee', shoes: null });
  assert.deepEqual(ana.msg.S.players[ana.msg.you].look, cleanLook(), 'who says nothing wears the orange');
  leo.send({ t: 'wear', look: 'frog' });
  assert.equal((await leo.until((m) => m.t === 'err')).code, 'bad');
  leo.send({ t: 'wear', look: { hat: 'cap' } });
  await seen({ hat: 'cap', shirt: null, shoes: null });
});

test('in public the jobs done outlive an empty room, and a payment is offered until the phone has it', async (t) => {
  let S;
  const { port } = await startPublic(t, { sim: { ...sim, createState: (saved) => (S = createState(saved)) } });
  const room = await make(port), ana = await enter(port, 'player-ana', room), you = ana.msg.you, before = S;
  S.players[you].jobs = 2;
  await ana.leave(); // the room empties, is saved and let go
  await new Promise((resolve) => setTimeout(resolve, 300));
  const back = await enter(port, 'player-ana', room);
  assert.notEqual(S, before, 'a new state');
  assert.equal(back.msg.S.players[you].jobs, 2);
  S.players[you].jobs = 3; S.pads.tree2 = UNLOCKS.tree2.cost - 1; S.wallet = 1; Object.assign(S.players[you], UNLOCKS.tree2.pad);
  const { pay } = (await back.until((m) => m.t === 'snap' && m.S.players[you].pay.length, 'paid')).S.players[you];
  assert.equal(pay[0].amount, 50);
  await back.leave();
  await new Promise((resolve) => setTimeout(resolve, 300));
  const again = await enter(port, 'player-ana', room);
  assert.deepEqual(again.msg.S.players[you].pay, pay, 'the same, not a second one');
  for (const n of ['x', [7], Array(101).fill('x')]) again.send({ t: 'got', n });
  await again.until(() => again.seen.filter((m) => m.t === 'err').length === 3, 'refused');
  again.send({ t: 'got', n: [pay[0].n] });
  await again.until((m) => m.t === 'snap' && !m.S.players[you].pay.length, 'settled');
});

test('coming back over a connection the server still holds brings the clothes of now', async (t) => {
  const { port } = await startPublic(t, { sim });
  const room = await make(port), old = await enter(port, 'player-ana', room), fresh = await connect(port);
  fresh.join('player-ana', room, { look: { hat: 'cap', shirt: null, shoes: null } });
  const msg = await fresh.until((m) => m.t === 'welcome');
  assert.equal(msg.you, old.msg.you); assert.equal(msg.S.players[msg.you].look.hat, 'cap');
});

for (const [name, open, secure] of [['at home', home, false], ['in public', (t) => startPublic(t), true]]) test(`the safety copy ${name}: only a cookie, read by nobody else, nothing kept`, async (t) => {
  const { port, dataDir } = await open(t), data = 'c29tZXRoaW5nLXdvcnRo_a2VlcGluZw-';
  assert.deepEqual((await request(port, 'GET', '/api/keep')).json, { data: null });
  const set = await send(port, data);
  assert.equal(set.status, 200);
  const [cookie, ...attributes] = set.headers['set-cookie'][0].split('; ');
  assert.equal(cookie, `keep=${data}`);
  assert.deepEqual(attributes, ['Path=/api/keep', 'Max-Age=31536000', 'HttpOnly', 'SameSite=Strict', ...(secure ? ['Secure'] : [])]);
  const back = await request(port, 'GET', '/api/keep', { headers: { Cookie: `other=1; ${cookie}` } });
  assert.deepEqual(back.json, { data });
  assert.equal(back.headers['cache-control'], 'no-store');
  for (const bad of ['', 'a;b', 'a\r\nX: 1', 'á', 'x'.repeat(901), 7, null, undefined]) {
    const res = await send(port, bad);
    assert.equal(res.status, 400, String(bad)); assert.equal(res.headers['set-cookie'], undefined);
  }
  assert.equal((await send(port, data, { Origin: 'https://elsewhere.example' })).status, 403);
  assert.equal((await request(port, 'DELETE', '/api/keep')).status, 405);
  assert.deepEqual((await request(port, 'GET', '/api/keep', { headers: { Cookie: 'keep=a%3Bb' } })).json, { data: null });
  for (const file of await fs.readdir(dataDir, { recursive: true, withFileTypes: true })) if (file.isFile()) assert.ok(!(await fs.readFile(path.join(file.parentPath, file.name), 'utf8')).includes(data), file.name);
});

// ---- The prize of autumn on the phone -----------------------------------------------------
// The pages' own closet and safety copy, of this version and of the one before autumn, on one storage.
async function phone(t) {
  const root = fileURLToPath(new URL('..', import.meta.url)); await fs.mkdir(path.join(root, 'tests/out'), { recursive: true });
  const dir = await fs.mkdtemp(path.join(root, 'tests/out/closet-')), data = new Map(), saved = new Map(); t.after(() => fs.rm(dir, { recursive: true, force: true }));
  execFileSync('tar', ['-x', '-C', dir], { input: execFileSync('git', ['archive', 'f819965', 'shared', 'client/closet.js', 'client/keep.js', 'package.json'], { cwd: root, maxBuffer: 2 ** 26, timeout: 30_000 }), timeout: 30_000 });
  const cookie = { data: null }, answer = (body) => ({ ok: true, status: 200, json: async () => body });
  const fake = {
    localStorage: { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k), key: (i) => [...data.keys()][i] ?? null, get length() { return data.size; } },
    document: { hidden: false, addEventListener() {} }, fetch: async (_, { method, body } = {}) => { if (method === 'POST') cookie.data = JSON.parse(body).data; return answer({ data: cookie.data }); },
    setTimeout: () => 0, // the page's own copying comes only when a test asks for it
  };
  for (const name in fake) { saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name)); Object.defineProperty(globalThis, name, { value: fake[name], configurable: true, writable: true }); }
  const putAway = () => { for (const [name, was] of saved) if (was) Object.defineProperty(globalThis, name, was); else delete globalThis[name]; };
  t.after(putAway);
  const hooks = registerHooks({ resolve: (id, ctx, next) => next(id.startsWith('/shared/') ? pathToFileURL(path.join(ctx.parentURL?.startsWith(pathToFileURL(dir).href) ? dir : root, id)).href : id, ctx) });
  const pages = {};
  try { for (const [name, base] of [['now', root], ['old', dir]]) pages[name] = { ...await import(pathToFileURL(path.join(base, 'client/closet.js'))), ...await import(pathToFileURL(path.join(base, 'client/keep.js'))) }; } finally { hooks.deregister(); }
  const unpacked = (text) => JSON.parse(Buffer.from(text, 'base64url'));
  return { ...pages, data, cookie, putAway, copy: (page) => { cookie.data = page.pack(); return unpacked(cookie.data); }, closet: () => JSON.parse(data.get('closet')) };
}
const HAT = PLACES.autumn.prize, helpedAt = (closet, n, room) => closet.collect([{ n, amount: 50, open: 3, place: 'autumn' }], room, 'autumn');

test('the hat of autumn is given once, waits for who helped, and lies in the safety copy', async (t) => {
  const p = await phone(t), closet = new p.now.Closet(); assert.equal(HAT, 'pizza');
  helpedAt(closet, 'a', 'farm1'); assert.deepEqual([closet.helpedIn, closet.owns(HAT)], [['autumn:farm1'], false]); assert.deepEqual(p.copy(p.now).i, ['autumn:farm1'], 'waits in the copy too');
  p.data.clear(); assert.equal(await p.now.restore(), true); assert.deepEqual(new p.now.Closet().helpedIn, ['autumn:farm1'], 'also when Safari forgot everything');
  const back = new p.now.Closet(); assert.equal(back.give(HAT), true); assert.equal(back.give(HAT), false); assert.equal(new p.now.Closet().give(HAT), false, 'also in another tab');
  helpedAt(back, 'b', 'farm2'); assert.deepEqual([back.owned, back.helpedIn], [[HAT], []], 'who has it waits for nothing');
  assert.deepEqual(p.copy(p.now).o, [HAT]); p.data.clear(); assert.equal(await p.now.restore(), true); const again = new p.now.Closet(); assert.ok(again.owns(HAT)); assert.equal(again.give(HAT), false);
});

test('a page of the version before, on the same phone, costs nobody a hat', async (t) => {
  const p = await phone(t); let closet = new p.now.Closet(); closet.shells = 500; closet.owned = ['cap', 'sandcastle']; closet.store(); closet.give(HAT); closet.toggle(HAT); assert.equal(closet.look.hat, HAT);
  const old = new p.old.Closet(); assert.equal(old.owns(HAT), false, 'it knows no such hat'); assert.equal(old.buy('frog'), true); assert.deepEqual(p.closet().owned, ['cap', 'sandcastle', 'frog'], 'and writes the closet without it');
  assert.ok(!p.copy(p.old).o.includes(HAT));
  assert.ok(p.copy(p.now).o.includes(HAT), 'the copy is whole again before anything else is written');
  closet = new p.now.Closet(); assert.deepEqual([closet.owned.toSorted(), closet.shells], [['cap', 'frog', 'pizza', 'sandcastle'], 100]); assert.equal(closet.give(HAT), false); assert.ok(p.closet().owned.includes(HAT), 'stored again at once');
  // Who helped and has not got it yet still waits, whatever the old page does meanwhile.
  p.data.clear(); helpedAt(new p.now.Closet(), 'c', 'farm1'); new p.old.Closet().give('beach'); assert.deepEqual(p.copy(p.old).i, ['autumn:farm1']); assert.deepEqual(new p.now.Closet().helpedIn, ['autumn:farm1']);
  // A copy brought back is as safe as a hat just won.
  p.data.clear(); p.cookie.data = Buffer.from(JSON.stringify({ o: [HAT], l: {} })).toString('base64url'); await p.now.restore(); new p.now.Closet(); new p.old.Closet().give('beach'); assert.deepEqual(new p.now.Closet().owned.toSorted(), ['beach', HAT]);
  // The same for a prize only a later version knows: this one keeps it, and wears or shows nothing it cannot draw.
  p.data.set('prizes', JSON.stringify([HAT, 'snowman', 7, 'a b', null])); closet = new p.now.Closet(); closet.give('sandcastle'); assert.ok(!closet.owned.includes('snowman')); assert.deepEqual(JSON.parse(p.data.get('prizes')), [HAT, 'snowman', 'beach', 'sandcastle']);
  assert.ok(p.copy(p.now).o.includes('snowman')); for (const odd of ['{', '7', '"pizza"', 'null']) { p.data.set('prizes', odd); assert.ok(new p.now.Closet().owns(HAT), odd); }
});

test('pages from before autumn are asked to reload: they would confirm its payments and forget who helped', async (t) => {
  const p = await phone(t), old = new p.old.Closet(); assert.equal(helpedAt(old, 'a', 'farm1'), 50); assert.deepEqual(old.helpedIn, []); p.putAway();
  const { port } = await startPublic(t, { sim }), room = await make(port), c = await connect(port); c.join('player-ana', room, { v: 9 });
  assert.equal((await c.until((m) => m.t === 'err')).code, 'version');
});

test('in the page: who was away at the end of autumn finds the hat, once, and no visitor does', async () => {
  const [{ setup }, { early }] = await Promise.all([import('./ui-helpers.js'), import('./fixtures.js')]);
  const c = await setup({ stubWorld: true, welcomeState: () => ({ ...early(), doneIn: ['spring', 'summer', 'autumn'], done: true, unlocked: { statue: true }, trip: null }) }), { page } = c;
  const closet = () => page.evaluate(() => JSON.parse(localStorage.getItem('closet'))), wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), sure = async (check, what) => { for (let i = 0; i < 300; i++) { if (await check()) return; await wait(25); } assert.fail(what); };
  const store = async (helpedIn) => { await page.evaluate((text) => localStorage.setItem('closet', text), JSON.stringify({ shells: 1, owned: [], look: {}, seen: [], helped: [], helpedIn })); await page.reload(); await c.join(); await wait(200); };
  try {
    await store(['autumn:otherroom']); assert.deepEqual((await closet()).owned, []);
    await store(['autumn:first']); await sure(async () => (await closet()).owned.includes(HAT), 'the hat'); assert.deepEqual((await closet()).owned, [HAT]);
    await sure(async () => (await page.locator('#toast').textContent()) === 'Vocês terminaram! Seu Chapéu de pizza está no guarda-roupa', 'said');
    await sure(() => c.kept && JSON.parse(Buffer.from(c.kept, 'base64url')).o.includes(HAT), 'copied');
    c.snap([{ e: 'done' }]); await wait(200); assert.equal((await closet()).owned.filter((id) => id === HAT).length, 1); assert.deepEqual(c.errors, []);
  } finally { await c.close(); }
});
