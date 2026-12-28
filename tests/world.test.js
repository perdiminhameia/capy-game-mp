// Browser tests of client/world.js through the gallery page.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch } from '../scripts/pw.mjs';
import { serve, openWorld } from '../scripts/shot-world.mjs';

let site; const browsers = {};
before(async () => { site = await serve(); for (const n of ['webkit', 'chromium']) browsers[n] = await launch(n); });
after(async () => { for (const n in browsers) await browsers[n].close(); await site.close(); });
// a small picture is enough here: the counts do not depend on its size
const open = async (name, query) => { const o = await openWorld(browsers[name], site.url, query, { scale: 1 }); return o; };

for (const name of ['webkit', 'chromium']) test(`${name}: fixtures, every event, resizing and odd views draw without errors`, async () => {
  const { page, errors } = await open(name, 'view=early&run=0');
  const r = await page.evaluate(() => {
    const kinds = Object.keys(sample()), out = {};
    for (const view of ['early', 'middle', 'late', 'kinds']) {
      V = views[view](); for (let i = 0; i < 3; i++) step(1 / 30);
      for (const k of kinds) { world.events([sample()[k]], V); step(1 / 30); }
      world.events([{ e: 'pick', hid: 'nobody', item: 'orange', src: 'tree1' }, { e: 'serve', pid: 'p1', item: 'juice', guest: 'gone' }, { e: 'unknown' }, { e: 'unlock', id: 'nothing' }], V);
      for (let i = 0; i < 12; i++) step(1 / 15); out[view] = world.stats();
    }
    // stations close and open again, everybody leaves, the local player is missing, nothing but the bare state
    for (let k = 0; k < 3; k++) { V.unlocked = {}; step(0.05); V = views.late(); V.unlocked.statue = true; step(0.05); }
    V.players = {}; V.guests = []; V.helpers = []; V.sources = {}; V.machines = {}; V.piles = {}; step(0.05); step(0); step(5);
    world.setLocal('nobody'); step(0.05); world.resize(844, 390, 3); step(0.05); out.ratio = world.renderer.getPixelRatio(); world.resize(390, 844, 1); world.setLocal('p1'); V = views.early(); step(0.05);
    const p = V.players.p1; out.at = world.screenOf(p.x, 0.5, p.z); out.away = world.screenOf(500, 0, 0); out.behind = world.screenOf(0, 0, 500); return out;
  });
  assert.deepEqual(errors, []); assert.equal(r.ratio, 2);
  assert.ok(r.at.visible && Math.abs(r.at.x - 195) < 40 && r.at.y > 250 && r.at.y < 600, JSON.stringify(r.at)); assert.equal(r.away.visible, false); assert.equal(r.behind.visible, false);
  for (const k of ['early', 'middle', 'late']) assert.ok(r[k].calls > 10 && r[k].triangles > 10000, k); await page.close();
});

test('ids nobody knows, inherited names and broken entities never stop the frame', async () => {
  const { page, errors } = await open('webkit', 'view=late&run=0');
  const r = await page.evaluate(() => {
    const odd = ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'nowhere', 'coin', 'capy', 'bubble', undefined, null, 7], out = { frames: 0, threw: [] }, base = views.late;
    const attempt = (what, fn) => { try { fn(); for (let i = 0; i < 3; i++) step(1 / 30); out.frames++; } catch (e) { out.threw.push(what + ': ' + e.message); } };
    step(0.03);
    for (const id of odd) {
      const name = String(id);
      attempt('guest pool ' + name, () => { V = base(); V.guests[0].pool = id; });
      attempt('guest kind ' + name, () => { V = base(); V.guests[0].kind = id; });
      attempt('want ' + name, () => { V = base(); V.guests[0].want = { item: id, qty: 2, got: 0 }; });
      attempt('role ' + name, () => { V = base(); V.helpers[0].role = id; });
      attempt('carry ' + name, () => { V = base(); V.players.p1.carry = [id, 'orange']; V.players.p1.color = id; V.players.p1.emote = { k: id, until: 1e9 }; });
      for (const e of [...Object.keys(sample()), id]) attempt('event ' + e + ' ' + name, () => { V = base(); step(0.01); const at = { x: 0, z: 0 };
        world.events([{ e, pid: 'p1', item: id, src: 'tree1', to: 'juicer', guest: 'g1', ...at }, { e, pid: 'p1', item: 'orange', src: id, to: id, guest: id, pool: id, at: id, id, k: id, ...at }, { e, pid: id, hid: id, item: 'orange', src: 'tree1', to: 'juicer', guest: 'g1', pool: 'poolA', id: 'statue', at: 'juicer' }], V); });
    }
    return out;
  });
  assert.deepEqual(r.threw, []); assert.ok(r.frames > 150); assert.deepEqual(errors, [], 'handled, not caught');
  // truly broken data costs only the broken thing (and one warning)
  const b = await page.evaluate(() => {
    V = views.late(); V.guests.unshift(null, { id: 'nan', kind: 'fox', x: NaN, z: 0 }, {}); V.helpers.unshift(null); V.players.zz = null; V.pads.statue = NaN; V.players.p1.x = NaN; step(0.03); world.events([null, 5, {}, { e: 'pick' }], V); step(0.03);
    V.players.p1.x = 1; step(0.03); const before = world.guests.size; for (let i = 0; i < 60; i++) step(0.05); const at = world.screenOf(1, 0.5, -4); return { before, calls: world.stats().calls, x: at.x, visible: at.visible };
  });
  assert.ok(b.before >= 13 && b.calls > 40 && b.visible && Math.abs(b.x - 195) < 60, JSON.stringify(b)); assert.ok(errors.length <= 1 && errors.every((e) => e.startsWith('World skipped')), errors.join()); await page.close();
});

test('on a sideways phone the compost basket and whoever stands beside it stay above the bottom row of buttons', async () => {
  const { page, errors } = await open('webkit', 'view=late&run=0');
  const low = await page.evaluate(() => {
    const c = STATIONS.compost, out = [], hw = c.solid.w / 2, hd = c.solid.d / 2;
    for (const [w, h] of [[667, 375], [844, 390], [932, 430]]) { world.resize(w, h, 1); for (const [x, z] of [[c.x + hw + 0.45, 11.05], [c.x + hw + 1.2, 11.05], [c.x, c.z - hd - 0.45], [c.x + hw + 0.8, c.z - hd - 0.8]]) {
      V.players.p1.x = x; V.players.p1.z = z; world.reset(); step(0.02); const feet = world.screenOf(x, 0, z + 0.4).y, front = world.screenOf(c.x, 0, c.z + hd).y; out.push({ w, x, z, low: Math.round(Math.max(feet, front)), row: h - 68 }); } }
    return out;
  });
  for (const p of low) assert.ok(p.low < p.row, JSON.stringify(p)); assert.deepEqual(errors, []); await page.close();
});

test('reset() shows the next view exactly: no smoothing, hidden items, effects or celebration left', async () => {
  const { page, errors } = await open('webkit', 'view=late&run=0');
  const r = await page.evaluate(() => {
    const drawn = () => { const b = world.batches, m = b.capy.m, near = (x) => { for (let i = 0; i < b.capy.n; i++) if (Math.abs(m[i * 16 + 12] - x) < 0.005) return true; return false; }; return { at5: near(5), eggs: b.egg.n, tray: b.tray.n, flying: world.flights.all.filter((f) => f.on).length, bits: world.particles.rect.filter(Boolean).length, party: world.party, cam: world.at.x }; };
    const next = () => { const S = views.early(); S.players = { p1: { ...S.players.p1, x: 5, z: -4, carry: ['egg', 'egg'] } }; return S; };
    V = next(); world.reset(); step(0); const wanted = world.at.x;
    V = views.late(); V.players.p1.x = 0; world.reset(); for (let i = 0; i < 10; i++) step(1 / 30);
    V.players.p1.carry = ['egg', 'egg']; const at = { x: 0, z: -4 }, pick = { e: 'pick', pid: 'p1', item: 'egg', src: 'coop1', ...at };
    world.events([pick, pick, { e: 'done', ...at }, sample().unlock, sample().pay], V); step(1 / 60);
    V = next(); world.reset(); step(1 / 60); return { ...drawn(), wanted };
  });
  assert.equal(r.at5, true, 'player drawn where the view says'); assert.equal(r.eggs, 2, 'both carried eggs visible'); assert.equal(r.tray, 1, 'hands already up');
  assert.equal(r.flying, 0); assert.ok(r.party <= 0 && r.bits <= 1, JSON.stringify(r)); assert.ok(Math.abs(r.cam - r.wanted) < 0.001, 'camera'); assert.deepEqual(errors, []); await page.close();
});

test('late garden stays inside the budget wherever the player stands, shadow pass included', async () => {
  const { page, errors } = await open('webkit', 'view=late&run=0');
  const worst = await page.evaluate(() => {
    const w = { calls: 0, triangles: 0 };
    for (const [cw, ch] of [[390, 844], [844, 390], [1280, 720]]) { world.resize(cw, ch, 1); for (let x = -7; x <= 7; x += 3.5) for (let z = -16; z <= 11; z += 4.5) { V.players.p1.x = x; V.players.p1.z = z; world.setLocal(null); world.setLocal('p1'); step(0.02); const s = world.stats(); w.calls = Math.max(w.calls, s.calls); if (s.triangles > w.triangles) { w.triangles = s.triangles; w.at = [cw, x, z]; } } }
    return w;
  });
  console.log('worst view', JSON.stringify(worst)); assert.deepEqual(errors, []); assert.ok(worst.calls <= 120, 'calls ' + worst.calls); assert.ok(worst.triangles <= 150000, 'triangles ' + worst.triangles); await page.close();
});

test('four players in full dress cost little, and the close view of the wardrobe shows the local player in the free part', async () => {
  const { page, errors } = await open('webkit', 'view=dressed&run=0');
  const r = await page.evaluate(() => {
    // the heaviest piece of every slot, for all four
    const weight = (id) => (world.clothes[id].mesh.geometry.index.count / 3) * (world.clothes[id].mesh.castShadow ? 2 : 1) * (id === 'ducks' ? 3 : 1), heavy = {}; for (const id in CLOTHES) { const s = CLOTHES[id].slot; if (!heavy[s] || weight(id) > weight(heavy[s])) heavy[s] = id; }
    const own = Object.values(V.players).map((p) => p.look); for (const p of Object.values(V.players)) p.look = heavy;
    step(0.03); const dressed = world.stats(), looks = own; for (const p of Object.values(V.players)) p.look = { hat: null, shirt: null, shoes: null }; step(0.03); const bare = world.stats();
    Object.values(V.players).forEach((p, i) => { p.look = looks[i]; }); const out = { more: dressed.triangles - bare.triangles, calls: dressed.calls, spots: [] };
    for (const [w, h, free] of [[390, 844, { x: 195, y: 180, w: 390, h: 250 }], [844, 390, { x: 175, y: 195, w: 350, h: 390 }]]) for (const [x, z] of [[0, -4], [-7.5, 11], [7.5, -16.5]]) {
      world.resize(w, h, 1); V.players.p1.x = x; V.players.p1.z = z; world.closeUp = free; for (let i = 0; i < 40; i++) step(1 / 30);
      const feet = world.screenOf(x, 0, z), top = world.screenOf(x, 1.7, z); out.spots.push({ x: Math.abs(feet.x - free.x), low: feet.y - free.y, high: free.y - top.y, half: free.h / 2 });
      world.closeUp = null; for (let i = 0; i < 40; i++) step(1 / 30);
    }
    // in a full garden nothing stands before the player, whichever the place
    const S = views.late(); V = S; world.reset(); world.resize(390, 844, 1); world.closeUp = { x: 195, y: 180, w: 390, h: 250 }; for (const [x, z] of [[-5.5, -11], [-4.4, 1.6], [-4.4, -4.2], [0, 0]]) { V.players.p1.x = x; V.players.p1.z = z; for (let i = 0; i < 30; i++) step(1 / 30); out.before = Math.max(out.before || 0, [...world.guests.values(), ...world.helpers.values()].filter((a) => world.inTheWay(a.x, a.z)).length); const pools = world.water.count; out.pools = Math.min(out.pools ?? 9, pools); }
    world.closeUp = null; for (let i = 0; i < 30; i++) step(1 / 30); out.allPools = world.water.count; out.garden = world.garden.meshes.every((m) => m.visible); world.closeUp = { x: 195, y: 180, w: 390, h: 250 }; V.players.p1.x = 0; V.players.p1.z = 9; for (let i = 0; i < 30; i++) step(1 / 30); out.gate = world.garden.meshes[4].visible; world.closeUp = null; for (let i = 0; i < 30; i++) step(1 / 30); V = views.dressed(); world.reset(); step(0.03);
    const c = world.camera; out.back = !c.view.enabled && Math.abs(c.near - world.dist * 0.3) < 1e-6;
    // odd clothes
    V.players.p1.x = 0; V.players.p1.z = -4; world.reset();
    for (const look of [null, 7, 'frog', { hat: 'constructor', shirt: 'frog', shoes: {} }, { hat: '__proto__' }, {}]) { V.players.p1.look = look; step(0.03); } out.n = world.clothes.frog.n; return out;
  });
  assert.deepEqual(errors, []); assert.ok(r.calls <= 120, 'calls ' + r.calls); assert.ok(r.more <= 12000, 'triangles more ' + r.more); assert.ok(r.back, 'the camera goes back'); assert.ok(r.before > 0 && r.pools < 4 && r.allPools === 4 && r.garden && r.gate === false, JSON.stringify(r)); assert.equal(r.n, 1, 'only the one who wears it as a hat');
  for (const s of r.spots) assert.ok(s.x < 12 && s.low < s.half && s.high < s.half && s.low + s.high > s.half * 0.7, JSON.stringify(r.spots)); console.log('full dress', r.more, 'triangles more,', r.calls, 'calls'); await page.close();
});

test('3000 frames of guests, players and effects coming and going create nothing new on the GPU', { timeout: 600000 }, async () => {
  const { page, errors } = await open('webkit', 'view=late&run=0');
  await page.setViewportSize({ width: 195, height: 422 }); await page.waitForFunction(() => world.w === 195);
  const run = (from, frames) => page.evaluate(([from, frames]) => {
    const kinds = ['rabbit', 'fox', 'panda', 'frog', 'bear', 'cat', 'duck'], pools = ['poolA', 'poolB', 'poolC', 'poolD'], events = Object.keys(sample());
    for (let f = from; f < from + frames; f++) {
      if (f % 4 === 0) { V.guests.shift(); const s = STATIONS[pools[f % 16 / 4]], [dx, dz] = s.seats[f % 3], wait = f % 8 === 0; V.guests.push({ id: 'n' + f, kind: kinds[(f / 4) % 7], pool: pools[f % 16 / 4], seat: f % 3, x: wait ? s.x + dx : 0, z: wait ? s.z + dz : 9, ry: 0, st: wait ? 'wait' : 'walk', want: wait ? { item: 'juice', qty: 2, got: 0 } : null, mood: (f % 40) / 40 }); }
      if (f % 25 === 0) { delete V.players['x' + (f - 25)]; V.players['x' + f] = { id: 'x' + f, name: 'Guest ' + f, color: 'mint', x: 2, z: 3, ry: 0, moving: true, carry: ['egg', 'melon'], emote: { k: 'wave', until: 1e9 } }; }
      if (f % 5 === 0) world.events([sample()[events[(f / 5) % events.length]]], V);
      V.players.p1.z = -4 + Math.sin(f / 60) * 12; step(1 / 30);
    }
    return { ...world.stats(), actors: world.players.size + world.helpers.size + world.guests.size, programs: world.renderer.info.programs.length, children: world.scene.children.length };
  }, [from, frames]);
  await run(0, 400); const a = await run(400, 100), b = await run(500, 2500); console.log('after 500 frames', JSON.stringify(a), 'after 3000', JSON.stringify(b));
  assert.deepEqual(errors, []); for (const k of ['geometries', 'textures', 'programs', 'children']) assert.equal(b[k], a[k], k); assert.ok(b.actors < 40); await page.close();
});

test('a lost WebGL context comes back', async () => {
  const { page, errors } = await open('webkit', 'view=late&run=0');
  const r = await page.evaluate(async () => {
    const c = document.getElementById('c'), wait = (n) => new Promise((ok) => c.addEventListener(n, () => setTimeout(ok, 0), { once: true }));
    const ink = () => { step(0.03); const k = document.createElement('canvas'); k.width = k.height = 40; const g = k.getContext('2d'); g.drawImage(c, 0, 0, 40, 40); return new Set(new Uint32Array(g.getImageData(0, 0, 40, 40).data.buffer)).size; };
    const before = ink(), ext = world.renderer.getContext().getExtension('WEBGL_lose_context'); let w = wait('webglcontextlost'); ext.loseContext(); await w;
    for (let i = 0; i < 5; i++) { world.events([sample().unlock], V); step(0.03); } world.resize(390, 844, 1);
    w = wait('webglcontextrestored'); ext.restoreContext(); await w; for (let i = 0; i < 3; i++) step(0.03); return { before, after: ink(), stats: world.stats() };
  });
  assert.ok(r.before > 100 && r.after > r.before * 0.6, JSON.stringify(r)); assert.ok(r.stats.calls > 30);
  assert.deepEqual(errors.filter((e) => !/context lost|context restored/i.test(e)), []); await page.close();
});

for (const name of ['webkit', 'chromium']) test(`${name}: a beach welcome, stock, flight, every event and mismatched views`, async () => {
  const { page, errors } = await open(name, 'view=beach&run=0');
  const r = await page.evaluate(() => {
    V.players.p2.emote = { k: 'heart', until: V.time + 30 }; V.helpers[1].rest = true;
    V.players.p1.look = { hat: 'beach', shirt: 'hawaii', shoes: 'lights' }; step(0.03);
    const B = world.batches, station = PLACES.summer.stations.vendor, speech = () => {
      const o = world.overlay, u = world.atlas.at.vendorCall.uv;
      for (let i = 0; i < o.n; i++) if (o.d[i * 17 + 7] === u[0] && o.d[i * 17 + 8] === u[1]) return true;
      return false;
    };
    const out = { place: world.place, model: B.vendor.n, vendorX: B.vendor.m[12], water: world.water.count, steam: !!world.steam, wings: B.macaw.m[13], bag: B.bag.n, stocked: B.biscoito.n, speech: speech() };
    V.sources.vendor.n = 0; step(0.03); out.packetsLost = out.stocked - B.biscoito.n; out.quiet = !speech();
    V.movers.vendor.x += 0.25; step(0.03); out.followed = B.vendor.m[12] > out.vendorX + 0.2;
    const all = sample(); all.sold = { ...all.pick, item: station.item, src: 'vendor' };
    let f = world.flights.next;
    for (const e of Object.values(all)) { world.events([e], V); step(0.03); }
    out.events = (world.flights.next - f + world.flights.all.length) % world.flights.all.length;
    const free = { x: 195, y: 180, w: 390, h: 250 }; world.closeUp = free; world.reset(); step(0.03); out.close = world.screenOf(V.players.p1.x, 1.15, V.players.p1.z); world.closeUp = null;
    for (const id of ['constructor', 'toString', '__proto__', 'nowhere', 'bag', 'palm', null, 7]) {
      world.setPlace(id); V.guests[0].kind = id; V.guests[1].pool = id; V.players.p1.carry = [id]; V.helpers[0].role = id; V.movers[id] = { x: 1, z: 0 };
      step(0.03); f = world.flights.next; world.events([{ e: 'made', at: id }, { e: 'pay', pool: id }, { e: 'put', pid: 'p1', item: id, to: id }, { e: 'pour', id }], V); step(0.03);
      if (world.place !== 'summer' || world.flights.next !== f) throw Error('unknown table entry');
    }
    V = views.late(); world.events(Object.values(sample()), V); step(0.03); out.foreignSpring = !world.water.visible && B.capy.n > 0 && !B.vendor.n;
    world.setPlace('spring'); V = views.beach(); world.events(Object.values(sample()), V); step(0.03); out.foreignBeach = !world.water.visible && world.batches.capy.n > 0 && !world.batches.fox.n;
    V = views.late(); step(0.03); out.back = world.water.visible && world.water.count === 4;
    return out;
  });
  assert.deepEqual(errors, []); assert.equal(r.place, 'summer'); assert.equal(r.model, 1); assert.equal(r.vendorX, 1); assert.equal(r.bag, 1);
  assert.equal(r.water, 3); assert.equal(r.steam, false); assert.ok(r.wings > 1 && r.wings < 1.4); assert.equal(r.packetsLost, 5); assert.ok(r.speech && r.quiet && r.followed, JSON.stringify(r));
  assert.ok(r.events >= 15 && r.close.visible && Math.abs(r.close.x - 195) < 5, JSON.stringify(r)); assert.ok(r.foreignSpring && r.foreignBeach && r.back); await page.close();
});

test('both early and busy beaches stay within the budget, including shadows and landscape', async () => {
  const { page, errors } = await open('webkit', 'view=beach&run=0');
  const worst = await page.evaluate(() => {
    const place = PLACES.summer, out = {};
    for (const view of ['beach', 'beach-early']) {
      V = views[view](); const w = (out[view] = { calls: 0, triangles: 0 });
      for (const [cw, ch] of [[390, 844], [844, 390], [1280, 720]]) {
        world.resize(cw, ch, 1); const b = place.world;
        for (let i = 0; i <= 6; i++) for (let j = 0; j <= 8; j++) {
          const x = b.minX + (b.maxX - b.minX) * i / 6, z = b.minZ + (b.maxZ - b.minZ) * j / 8;
          V.players.p1.x = x; V.players.p1.z = z; world.setLocal(null); world.setLocal('p1'); step(0.02);
          const s = world.stats(); w.calls = Math.max(w.calls, s.calls); if (s.triangles > w.triangles) { w.triangles = s.triangles; w.at = [cw, x, z]; }
        }
      }
    }
    return out;
  });
  console.log('worst beaches', JSON.stringify(worst)); assert.deepEqual(errors, []);
  for (const [view, s] of Object.entries(worst)) assert.ok(s.calls <= 120 && s.triangles <= 150000, view + ' ' + JSON.stringify(s)); await page.close();
});

test('20 journeys keep one renderer and release the old place’s geometries and textures', async () => {
  const { page, errors } = await open('webkit', 'view=late&run=0');
  const r = await page.evaluate(() => {
    const renderer = world.renderer, canvas = renderer.domElement, result = [], count = () => ({ ...renderer.info.memory, children: world.scene.children.length });
    let atlasFreed = 0, waterFreed = 0, detached = 0, same = true; step(0.03); const initial = count();
    for (let i = 0; i < 20; i++) {
      const old = world.land;
      world.atlas.texture.addEventListener('dispose', () => atlasFreed++); world.water.geometry.addEventListener('dispose', () => waterFreed++);
      travel(); if (!old.parent) detached++;
      step(0.03); step(0.03); result.push(count()); same &&= world.renderer === renderer && renderer.domElement === canvas;
    }
    return { result, initial, same, atlasFreed, waterFreed, detached };
  });
  assert.deepEqual(errors, []); assert.ok(r.same); assert.equal(r.atlasFreed, 20); assert.equal(r.waterFreed, 20); assert.equal(r.detached, 20);
  for (let i = 0; i < r.result.length; i++) assert.deepEqual(r.result[i], i % 2 ? r.initial : r.result[0], `journey ${i + 1}`); await page.close();
});

test('the counts on the machines show whole circles, in every place', async () => {
  for (const view of ['late', 'beach']) {
    const { page, errors } = await open('webkit', `view=${view}&run=0`);
    const seen = await page.evaluate(() => {
      const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), out = {};
      V.helpers = []; V.guests = []; for (const id in V.players) if (id !== 'p1') delete V.players[id];
      // dark pixels of the badges around the front of a station
      const dark = (s) => { step(0); const src = world.renderer.domElement, k = src.width / world.w, at = world.screenOf(s.x, 0.4, s.z + 0.85); c.width = src.width; c.height = src.height; g.drawImage(src, 0, 0);
        const d = g.getImageData((at.x - 40) * k, (at.y - 18) * k, 80 * k, 36 * k).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 75) < 14 && Math.abs(d[i + 1] - 48) < 14 && Math.abs(d[i + 2] - 39) < 14) n++; return n; };
      for (const id in V.machines) {
        const s = world.cfg.stations[id]; V.machines[id] = { in: 0, out: 1, p: 0 }; const me = V.players.p1; me.x = s.x - 3 * Math.sign(s.x || 1); me.z = s.z + 1; me.carry = []; for (let i = 0; i < 90; i++) step(1 / 30);
        const whole = dark(s), { layers } = world.batches[world.models[id]].mesh; layers.set(1); const free = dark(s); layers.set(0); out[id] = [whole, free];
      }
      return out;
    });
    assert.deepEqual(errors, []); assert.ok(Object.keys(seen).length >= 2);
    for (const [id, [whole, free]] of Object.entries(seen)) assert.ok(free > 200 && whole >= free * 0.97, `${id}: ${whole} of ${free} pixels`);
    await page.close();
  }
});
