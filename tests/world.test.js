// Browser tests of client/world.js through the gallery page.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch } from '../scripts/pw.mjs';
import { serve, openWorld } from '../scripts/shot-world.mjs';
import { PLACES } from '../shared/config.js';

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
    for (const view of ['beach', 'beach-early', 'beach-late', 'beach-half', 'beach-sun', 'beach-away']) {
      V = views[view](); V.players.p1.color = 'caramel'; const w = (out[view] = { calls: 0, triangles: 0 });
      // everything built with every tray full is the heaviest there is
      if (view === 'beach-late') for (const id in V.machines) V.machines[id] = { in: 10, out: 8, p: 0.6 };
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

test('another room of the same season can stand differently: everything is drawn where it is there, and the old one is let go', async () => {
  const { page, errors } = await open('webkit', 'view=beach&run=0&layout=3.2');
  const r = await page.evaluate(async () => {
    const { beach } = await import('/tests/fixtures.js'), { placeOf } = await import('/shared/config.js'), renderer = world.renderer, out = { counts: [], wrong: [] };
    const drawn = () => {
      const { stations, unlocks } = placeOf(V), B = world.batches, has = (batch, x, z) => { for (let i = 0; i < batch.n; i++) if (Math.abs(batch.m[i * 16 + 12] - x) < 0.01 && Math.abs(batch.m[i * 16 + 14] - z) < 0.01) return true; return false; };
      for (const id of ['opener', 'grill', 'chairsA', 'tideB', 'palm3', 'breading']) { const s = stations[id]; V.players.p1.x = s.x; V.players.p1.z = s.z + 2; world.reset(); step(1 / 30); if (!has(B[s.model], s.x, s.z)) out.wrong.push([V.layouts?.summer, id]); }
      if (world.cfg !== placeOf(V) || world.cfg.unlocks !== unlocks) out.wrong.push('cfg');
    };
    drawn();
    for (const layout of ['1.1', '0.0', undefined, '5.4', '1.1']) {
      const old = world.land; V = beach(layout); world.setPlace('summer', V.layouts); drawn(); if (old.parent) out.wrong.push('kept'); if (world.renderer !== renderer) out.wrong.push('renderer');
      out.counts.push([renderer.info.memory.geometries, renderer.info.memory.textures]); const land = world.land; world.setPlace('summer', V.layouts); if (world.land !== land) out.wrong.push('built twice');
    }
    return out;
  });
  assert.deepEqual(errors, []); assert.deepEqual(r.wrong, []); assert.deepEqual(r.counts[4], r.counts[0], 'nothing piles up'); await page.close();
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

test('the beach’s second half: every station, seated guests, the net, the truck and its bay', async () => {
  const { page, errors } = await open('webkit', 'view=beach-late&run=0');
  const r = await page.evaluate(() => {
    const B = () => world.batches, sprite = (layer, name) => { const u = world.atlas.at[name].uv; let n = 0; for (let i = 0; i < layer.n; i++) if (layer.d[i * 17 + 7] === u[0] && layer.d[i * 17 + 8] === u[1]) n++; return n; };
    const look = (x, z) => { V.players.p1.x = x; V.players.p1.z = z; world.reset(); step(1 / 30); step(1 / 30); }, out = {};
    out.icons = Object.entries(world.padIcons).filter(([, icon]) => icon === 'spark' || !world.atlas.at[icon]).map(([id]) => id); out.acai = world.padIcons.acai;
    look(2, 3); out.kitchen = ['acaiBar', 'toppings', 'grill', 'fryer'].map((k) => B()[k].n);
    look(5, -9); out.chairs = B().chairs.n; out.water = world.water.count; out.parasols = world.life.shades.filter((p) => p.mesh.visible).length;
    const seated = [...world.guests].filter(([id]) => V.guests.find((g) => g.id === id).pool.startsWith('chairs')).map(([, a]) => [a.chair, a.wet, a.y]);
    out.seated = seated.length; out.sat = seated.every(([chair, wet, y]) => chair && wet === 1 && y > -0.05 && y < 0.2);
    const sits = []; for (const k of PLACES.summer.guests) { const b = B()[k]; for (let i = 0; i < b.n; i++) if (b.a[i * 4 + 1] === -1) sits.push(k); } out.legs = sits.length;
    look(3, 10); out.castle = B().castle.n; look(2.7, -12.5); out.breading = B().breading.n; look(6.8, 6); out.skewer = B().skewer.n;
    // at the fence: the truck, its wheels, all the pieces and their count
    V.machines.skewer.in = 0; V.players.p1.carry = []; look(6.2, 12.15); out.truck = [B().truck.n, world.life.wheels.n, B().queijo.n, world.life.bays.n]; const on = world.screenOf(6.2, 1, 14.4); out.seen = on.visible && on.y < 844 - 90;
    V.sources.truck.n = 3; step(1 / 30); out.fewer = out.truck[2] - B().queijo.n;
    world.events([sample().honk], V); step(1 / 30); out.honk = sprite(world.overlay, 'honk'); for (let i = 0; i < 90; i++) step(1 / 30); out.quiet = sprite(world.overlay, 'honk');
    // wheels turn one way coming and the other way reversing; away, only the painted place is left
    let spin = world.life.spin; V.movers.truck = { x: 8, z: 14.4, ry: -Math.PI / 2, moving: true, here: false }; step(1 / 30); spin = world.life.spin; V.movers.truck.x = 7.8; step(1 / 30); out.coming = world.life.spin - spin; spin = world.life.spin; V.movers.truck.x = 8; step(1 / 30); out.going = world.life.spin - spin;
    V = views['beach-away'](); V.machines.skewer.in = 0; V.players.p1.carry = []; look(6.2, 12.15); out.away = [B().truck.n, world.life.wheels.n, B().queijo.n, world.life.bays.n];
    // the net: standing still beside it hauls it
    V = views['beach-late'](); look(5.6, -18.7); const net = world.places.net; V.players.p1.moving = false; for (let i = 0; i < 30; i++) step(1 / 30); out.hauled = net.work; out.shrimps = B().camaraoCru.n; V.players.p1.moving = true; for (let i = 0; i < 40; i++) step(1 / 30); out.rest = net.work;
    let f = world.flights.next; world.events([{ e: 'pick', pid: 'p1', item: 'camaraoCru', src: 'net', x: 5.6, z: -18.7 }, { e: 'pick', pid: 'p1', item: 'queijo', src: 'truck', x: 6, z: 12 }, { e: 'pick', pid: 'p1', item: 'tigela', src: 'acaiBar', x: 2, z: 4 }], V); out.flights = world.flights.next - f;
    // the first half only: nothing of the second is there
    V = views['beach-half'](); look(3, 8); out.half = ['acaiBar', 'truck', 'castle', 'grill'].map((k) => B()[k].n).concat(world.life.bays.n, world.life.shades.filter((p) => p.mesh.visible).length);
    // views without shades or movers, and ids nobody knows
    V = views['beach-late'](); delete V.shades; delete V.movers; look(5, -9); look(6, 12); V.shades = { constructor: { x: 1 }, chairsA: null, chairsB: { x: NaN } }; V.movers = { truck: null, nowhere: { x: 0, z: 0 } }; world.events([{ e: 'honk' }, { e: 'pick', pid: 'p1', item: 'queijo', src: 'truck' }], V); step(1 / 30);
    return out;
  });
  assert.deepEqual(errors, []); assert.deepEqual(r.icons, []); assert.equal(r.acai, 'acaiBar'); assert.deepEqual(r.kitchen, [1, 1, 1, 1]); assert.deepEqual([r.breading, r.skewer, r.castle], [1, 1, 1]);
  assert.equal(r.chairs, 2); assert.equal(r.water, 3, 'no water under the chairs'); assert.equal(r.parasols, 2); assert.ok(r.seated === 6 && r.sat && r.legs === 6, JSON.stringify(r));
  assert.deepEqual(r.truck, [1, 4, PLACES.summer.stations.truck.load - 1, 1]); assert.ok(r.seen, 'the truck is in the picture from the fence'); assert.equal(r.fewer, PLACES.summer.stations.truck.load - 4); assert.equal(r.honk, 1); assert.equal(r.quiet, 0);
  assert.ok(r.coming > 0 && r.going < 0, 'wheels ' + r.coming + ' ' + r.going); assert.deepEqual(r.away, [0, 0, 0, 1]);
  assert.ok(r.hauled > 0.9 && r.rest < 0.1 && r.shrimps >= 7, JSON.stringify(r)); assert.equal(r.flights, 3); assert.deepEqual(r.half, [0, 0, 1, 0, 0, 0]); await page.close();
});

test('shade: the parasol glides, one mark and a sun per guest tell, and the pushers raise their arms', async () => {
  const { page, errors } = await open('webkit', 'view=beach-sun&run=0');
  const r = await page.evaluate(() => {
    const sprite = (layer, name) => { const u = world.atlas.at[name].uv; let n = 0; for (let i = 0; i < layer.n; i++) if (layer.d[i * 17 + 7] === u[0] && layer.d[i * 17 + 8] === u[1]) n++; return n; }, out = {};
    V.players.p1.x = 6.8 + V.shades.chairsA.mark; V.players.p1.z = -9.45; V.piles = {}; world.reset(); for (let i = 0; i < 20; i++) step(1 / 30);
    const p = world.life.byPool.chairsA; out.bad = [sprite(world.onGround, 'shadeMark'), sprite(world.onGround, 'shadeOk'), sprite(world.overlay, 'sun'), p.mesh.material.opacity];
    out.waiting = V.guests.filter((g) => g.pool.startsWith('chairs') && g.st === 'wait').length;
    out.push = world.players.get('p1').push;
    // a new snapshot moves the parasol: it is drawn on the way there, then there
    const from = p.mesh.position.x; V.shades.chairsA.x += 0.5; step(1 / 60); out.glide = p.mesh.position.x - from; for (let i = 0; i < 40; i++) step(1 / 30); out.there = p.mesh.position.x - from;
    // coins of the chairs behind are drawn over the canopy that hangs before them, which stays solid
    V.players.p1.x = 5; V.players.p1.z = -4.5; V.helpers = []; V.shades.chairsA = { x: 1, mark: 1, ok: true }; for (let i = 0; i < 30; i++) step(1 / 30); out.clear = [p.mesh.material.opacity, sprite(world.overlay, 'coin')]; V.piles.chairsB = 40; step(1 / 30); out.over = [p.mesh.material.opacity, sprite(world.overlay, 'coin')];
    V.shades.chairsB = { x: 0, mark: 0, ok: true }; step(1 / 30); out.good = [sprite(world.onGround, 'shadeMark'), sprite(world.onGround, 'shadeOk'), sprite(world.overlay, 'sun')];
    // the jaguar at the foot pushes with raised arms; elsewhere it walks as anybody does
    V = views['beach-late'](); V.players.p1.x = 4; V.players.p1.z = -9; world.reset(); const shader = () => V.helpers.find((q) => q.role === 'shader'), id = shader().id;
    Object.assign(shader(), { x: 6.8 + V.shades.chairsA.x, z: -9.05 }); step(1 / 30); out.jaguar = world.helpers.get(id).push;
    Object.assign(shader(), { x: 3, z: -6 }); for (let i = 0; i < 30; i++) step(1 / 30); out.walking = world.helpers.get(id).push; return out;
  });
  assert.deepEqual(errors, []); assert.deepEqual(r.bad.slice(0, 3), [2, 0, r.waiting]); assert.ok(r.push > 0.9, 'the player pushes ' + r.push); assert.ok(r.glide > 0.02 && r.glide < 0.4 && r.there > 0.48, JSON.stringify(r));
  assert.ok(r.clear[0] > 0.95 && r.over[0] > 0.95 && r.over[1] - r.clear[1] === 4, JSON.stringify(r)); assert.deepEqual(r.good, [0, 2, 0]); assert.ok(r.jaguar > 0.9 && r.walking < 0.1, JSON.stringify(r)); await page.close();
});

test('castle pieces follow savings, animate alone, settle, reset, jump and tolerate odd pads', async () => {
  const { page, errors } = await open('webkit', 'view=castle-0&run=0&x=-1&z=10&layout=3.2');
  const r = await page.evaluate(async () => {
    const out = { stages: [], times: [] }, run = (n) => { for (let i = 0; i < n; i++) step(1 / 30); }, at = (n) => { V = views[n === 16 ? 'castle-done' : 'castle-' + n](); V.players.p1.x = -1; V.players.p1.z = 10; };
    for (let n = 0; n <= 16; n++) {
      at(n); world.reset(); step(1 / 30);
      out.stages.push([world.life.castleStep, world.batches.castle.n, world.batches.castlePiece.n, world.batches.castle.m[5], world.batches.castle.m[12], world.batches.castle.m[14]]);
    }
    at(0); world.reset(); step(1 / 30); out.memory = [];
    for (let n = 1; n <= 16; n++) {
      at(n); if (n === 1) world.events([{ e: 'piece', id: 'castle', n, x: -3, z: 8.2 }], V); const t = performance.now(); step(1 / 30); out.times.push(performance.now() - t);
      if (n === 1) out.started = [world.batches.castle.m[13], world.batches.castlePiece.n, world.batches.castlePiece.m[13], world.life.castleAge, world.batches.castlePiece.mesh.geometry.index.count / 3];
      if (n === 16) out.finish = [world.batches.castlePiece.n, world.life.castleAge];
      run(n === 16 ? 47 : 26); if (n === 1) out.rest = [world.batches.castlePiece.n, world.batches.castle.m[13], world.batches.castle.m[5]];
      out.memory.push(world.renderer.info.memory.geometries);
    }
    at(0); world.reset(); step(1 / 30); for (let n = 1; n <= 4; n++) { at(n); step(1 / 30); run(26); out.memory.push(world.renderer.info.memory.geometries); }
    const mesh = world.batches.castle.mesh; mesh.onBeforeShadow(); out.shadow = [mesh.geometry.drawRange.count, mesh.geometry.userData.casting]; mesh.onAfterShadow(); out.shadowAfter = mesh.geometry.drawRange.count;
    at(2); world.reset(); step(1 / 30); at(8); step(1 / 30); out.jump = [world.life.castleStep, world.life.castleFrom, world.batches.castlePiece.n];
    at(8); world.reset(); step(1 / 30); out.reset = [world.life.castleStep, world.batches.castlePiece.n];
    // somebody fills it again while a piece is still rising: it gets to its place, then the next ones come
    at(1); world.reset(); step(1 / 30); at(3); step(1 / 30); at(6); run(8); out.busy = [world.life.castleStep, world.life.castleFrom, world.batches.castlePiece.n]; run(18); out.next = [world.life.castleStep, world.life.castleFrom, world.batches.castlePiece.n]; run(26); out.after = [world.life.castleStep, world.batches.castlePiece.n];
    out.bad = []; for (const value of [undefined, NaN, -1, 1e30]) { at(0); V.pads = value === undefined ? undefined : { castle: value }; world.reset(); step(1 / 30); out.bad.push(world.life.castleStep); }
    const { castle } = await import('/world/beach-things.js'); out.build = [];
    for (let pass = 0; pass < 4; pass++) for (let n = 1; n <= 16; n++) { const t = performance.now(); world.life.castleGeometry(world.batches.castle, castle(0, n - 1, n < 9)); world.life.castleGeometry(world.batches.castlePiece, castle(n - 1, n, false, false)); if (pass) out.build.push(performance.now() - t); }
    return out;
  });
  assert.deepEqual(errors, []); for (let n = 0; n <= 16; n++) assert.deepEqual(r.stages[n], [n, 1, 0, 1, -3, 8.2].map((v, i) => i === 5 ? Math.fround(v) : v));
  assert.equal(r.started[0], 0); assert.equal(r.started[1], 1); assert.ok(r.started[2] < -0.5 && r.started[3] < 0.1); assert.equal(r.started[4], 12);
  assert.deepEqual(r.rest, [0, 0, 1]); assert.deepEqual(r.jump, [8, 2, 1]); assert.deepEqual(r.reset, [8, 0]); assert.equal(r.finish[0], 1); assert.ok(r.finish[1] < 0.1);
  assert.deepEqual([r.busy, r.next, r.after], [[3, 1, 1], [6, 3, 1], [6, 0]]);
  assert.equal(r.shadow[0], r.shadow[1]); assert.equal(r.shadowAfter, Infinity);
  assert.deepEqual(r.bad, [0, 0, 0, 15]); assert.ok(Math.max(...r.memory.slice(2)) - Math.min(...r.memory.slice(2)) <= 1, JSON.stringify(r.memory));
  console.log('castle step frame ms', JSON.stringify(r.times), 'geometry-only ms', JSON.stringify(r.build)); await page.close();
});

test('the ending turns the beach to golden hour with fireworks, and the day comes back', async () => {
  const { page, errors } = await open('webkit', 'view=beach-late&run=0');
  const r = await page.evaluate(() => {
    const light = () => [world.scene.background.getHex(), world.sun.color.getHex(), world.sun.intensity, world.skyLight.color.getHex(), world.skyLight.groundColor.getHex(), world.skyLight.intensity, world.look.dusk.value, world.sunDir.y], run = (s) => { for (let i = 0; i < s * 30; i++) step(1 / 30); }, out = {};
    V.players.p1.x = -1; V.players.p1.z = 8; V.done = false; world.reset(); step(1 / 30); out.height = world.batches.castle.m[5];
    out.day = light(); const z = world.at.z; V.done = true; world.events([sample().done], V); run(6);
    out.eve = light(); out.bursts = world.life.fireworks.count; out.looked = z - world.at.z;
    V.players.p1.moving = true; run(2); out.back = Math.abs(world.at.z - z); V.players.p1.moving = false; run(2); out.stays = Math.abs(world.at.z - z);
    run(22); out.after = light(); const n = world.life.fireworks.count; run(40); out.later = world.life.fireworks.count - n;
    // cut short: by a new welcome, and by a journey
    world.events([sample().done], V); run(4); world.reset(); step(1 / 30); out.reset = light();
    world.events([sample().done], V); step(1 / 30); run(4); world.setPlace('spring'); V = views.late(); step(1 / 30); out.spring = light();
    V = views.late(); world.events([sample().done], V); run(1); out.party = world.party; out.springDone = light(); return out;
  });
  assert.deepEqual(errors, []); assert.equal(r.height, 1);
  assert.ok(r.eve[6] > 0.99 && r.eve[7] < r.day[7] - 0.2 && r.eve[0] !== r.day[0], JSON.stringify(r.eve)); assert.ok(r.bursts >= 3, 'bursts ' + r.bursts);
  assert.ok(r.looked > 8, 'the camera looks to the sea ' + r.looked); assert.ok(r.back < 0.2 && r.stays < 0.2, 'whoever walks on keeps the camera ' + r.back + ' ' + r.stays);
  assert.deepEqual(r.after, r.day); assert.ok(r.later >= 1); assert.deepEqual(r.reset, r.day);
  assert.deepEqual(r.spring.slice(1, 4), [0xffe9cb, 2.45, 0xfdf6ee]); assert.equal(r.spring[6], 0); assert.deepEqual(r.springDone, r.spring); assert.ok(r.party > 4, 'spring keeps its celebration'); await page.close();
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

test('shadows may be drawn less often: the frames between cost less, and the picture is as good as the same', async () => {
  const { page, errors } = await open('chromium', 'view=late&run=0');
  const r = await page.evaluate(() => {
    const picture = () => { const gl = world.renderer.getContext(), { width, height } = world.renderer.domElement, p = new Uint8Array(width * height * 4); gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
    const run = (n) => { const calls = []; for (let i = 0; i < n; i++) { step(1 / 60); calls.push(world.stats().calls); } return calls; };
    run(12); const every = run(6), a = picture();
    world.shadowEvery = 3; const third = run(9), b = picture(); let apart = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 40) apart++;
    world.reset(); const fresh = run(1); let turned = 0; for (let i = 0; i < 3; i++) { world.resize(844, 390, 1); run(1); world.resize(390, 844, 1); turned += run(1)[0] / 3; run(2); } world.shadowEvery = 1; return { every, third, fresh, turned, apart: apart / a.length };
  });
  assert.deepEqual(errors, []); const full = Math.min(...r.every);
  assert.equal(r.third.filter((n) => n < full - 5).length, 6, JSON.stringify(r)); assert.ok(r.fresh[0] >= full - 5, 'a new view has its shadows at once'); assert.ok(r.turned >= full - 5, `a new size as well: ${r.turned}`); assert.ok(r.apart < 0.02, String(r.apart)); await page.close();
});
