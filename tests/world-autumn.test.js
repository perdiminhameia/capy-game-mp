// The farm drawn in the gallery, from the same view and event types as the real clients.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch } from '../scripts/pw.mjs';
import { openWorld, serve } from '../scripts/shot-world.mjs';

let site; const browsers = {};
before(async () => { site = await serve(); for (const n of ['webkit', 'chromium']) browsers[n] = await launch(n); });
after(async () => { for (const n in browsers) await browsers[n].close(); await site.close(); });
const open = (name = 'webkit', view = 'autumn') => openWorld(browsers[name], site.url, `view=${view}&run=0`, { scale: 1 });

for (const engine of ['webkit', 'chromium']) test(`${engine}: autumn welcome, labelled kitchen, partial and old views`, async () => {
  const { page, errors } = await open(engine);
  const r = await page.evaluate(async () => {
    const { AUTUMN_LIGHT } = await import('/world/autumn.js'), { AUTUMN_PAINT } = await import('/world/autumn-paint.js');
    const B = world.batches, s = PLACES.autumn.stations, at = world.atlas.at, out = {};
    const focus = (x, z) => { Object.assign(V.players.p1, { x, z, carry: [] }); world.reset(); step(0.02); };
    const sprites = (layer, id) => {
      const u = at[id].uv, list = []; for (let i = 0; i < layer.n; i++) { const j = i * 17; if (layer.d[j + 7] === u[0] && layer.d[j + 8] === u[1]) list.push([...layer.d.slice(j, j + 17)]); } return list;
    };
    const board = () => sprites(world.overlay, 'recipeBoard').length;
    out.place = world.place; out.icons = Object.values(world.padIcons).every((k) => k !== 'spark' && at[k]); out.allPaint = Object.keys(AUTUMN_PAINT).every((k) => at[k]);
    const light = () => [world.scene.background.getHex(), world.skyLight.groundColor.getHex(), world.sun.color.getHex(), world.sun.intensity, world.skyLight.color.getHex(), world.skyLight.intensity, world.sunDir.y, world.look.dusk.value];
    out.enter = light(); out.expected = [AUTUMN_LIGHT.sky, AUTUMN_LIGHT.grounds, AUTUMN_LIGHT.sunColor, AUTUMN_LIGHT.sunIntensity, AUTUMN_LIGHT.skyColor, AUTUMN_LIGHT.skyIntensity];
    focus(-5.2, -6.5);
    out.kitchen = ['bench', 'oven', 'press', 'dough', 'dairy', 'bed'].map((k) => B[k].n);
    out.board = board(); out.parts = ['massa', 'mussarela', 'tomate'].map((i) => sprites(world.overlay, i).map((d) => d[14]));
    out.ticks = sprites(world.overlay, 'done').length; out.counts = sprites(world.onGround, 'badge').length; out.progress = sprites(world.onGround, 'ring').length;
    out.built = Array.from({ length: B.mussarela.n }, (_, i) => B.mussarela.m[16 * i + 13]).filter((y) => y > 0.79).length;
    V.benches.benchA.for = null; step(0.04); out.shared = [board(), sprites(world.overlay, 'tomate').length, sprites(world.overlay, 'massa').length, sprites(world.overlay, 'mussarela').length];
    V.benches.benchA = { for: null, has: [], out: 'cruaMarguerita' };
    const rawHeight = () => { const b = B.cruaMarguerita; for (let i = 0; i < b.n; i++) if (Math.abs(b.m[i * 16 + 12] - s.benchA.x) < 0.01) return b.m[i * 16 + 13]; return -1; };
    step(0.02); step(0.06); out.bounce = rawHeight(); out.hideBoard = board(); for (let i = 0; i < 7; i++) step(0.1); out.resting = rawHeight();
    out.fire = sprites(world.onGround, 'hearth').find((d) => Math.abs(d[0] - s.oven.x) < 0.01)?.[6]; V.ovens.oven.in = []; step(0.02); out.idle = sprites(world.onGround, 'hearth').find((d) => Math.abs(d[0] - s.oven.x) < 0.01)?.[6];
    V.sources.vine1.n = 6; step(0.03); out.vine = Array.from({ length: B.uva.n }, (_, i) => B.uva.m[i * 16 + 13]).filter((y) => y > 1).length;
    focus(3, -10.5); out.steamPot = [...world.seeds.array.slice(0, world.steam.geometry.instanceCount * 4)].some((v, i) => (i % 4 === 1) && v > 1);
    V.machines.pot.in = 0; for (let i = 0; i < 8; i++) step(0.1); out.steamIdle = [...world.seeds.array.slice(0, world.steam.geometry.instanceCount * 4)].some((v, i) => (i % 4 === 1) && v > 1);
    focus(6.8, -12.6); out.crown = world.places.araucaria2.clearance;
    focus(4, -12.6); out.clear = world.places.araucaria2.clearance;
    focus(-5.2, -6.5); delete V.benches; delete V.ovens; delete V.sources; delete V.machines; delete V.piles; delete V.guests; delete V.helpers; delete V.pads;
    step(0.03); out.old = [board(), B.bench.n, B.oven.n];
    V = views['autumn-early'](); focus(-2.4, -0.3); out.early = [B.bench.n, B.vine.n, B.forno.n, world.water.count];
    world.setPlace('spring'); V = views.early(); step(0.03); out.leave = light();
    return out;
  });
  assert.deepEqual(errors, []);
  assert.equal(r.place, 'autumn'); assert.ok(r.icons && r.allPaint); assert.deepEqual(r.enter.slice(0, 6), r.expected);
  assert.ok(r.enter[6] < r.leave[6] - 0.17); assert.deepEqual(r.leave.slice(2, 6), [0xffe9cb, 2.45, 0xfdf6ee, 2.05]); assert.equal(r.leave[7], 0);
  assert.deepEqual(r.kitchen, [1, 1, 1, 1, 1, 1]); assert.equal(r.board, 1); assert.equal(r.ticks, 2); assert.ok(r.counts >= 6 && r.progress >= 4);
  assert.deepEqual(r.parts, [[1], [1], [Math.fround(0.4)]]); assert.ok(r.built >= 4); assert.deepEqual(r.shared, [1, 0, 1, 1]);
  assert.ok(r.bounce > 0.81 && Math.abs(r.resting - 0.76) < 0.001); assert.equal(r.hideBoard, 0); assert.ok(r.fire > r.idle + 0.08);
  assert.ok(r.vine >= 6 && r.steamPot && !r.steamIdle && r.crown < 0.74 && r.clear > 0.99, JSON.stringify(r));
  assert.deepEqual(r.old, [0, 1, 1]); assert.deepEqual(r.early, [0, 1, 0, 1]); await page.close();
});

test('tables, tubs and helpers settle into distinct poses; orders, stock and coins fly to the right places', async () => {
  const { page, errors } = await open('webkit', 'autumn-full');
  const r = await page.evaluate(async () => {
    const { TABLE_PIZZA, TABLE_SEAT_Y, WATER_Y } = await import('/world/autumn-stations.js');
    const { BENCH_BOARD, OVEN_SPOTS } = await import('/world/autumn-counters.js');
    const B = world.batches, s = PLACES.autumn.stations, pid = V.players.p1.id, res = {};
    const focus = (x, z) => { Object.assign(V.players[pid], { x, z, carry: [] }); world.reset(); step(0.02); };
    const rect = (name) => { const o = world.overlay, uv = world.atlas.at[name].uv, list = []; for (let j = 0; j < o.n * 17; j += 17) if (o.d[j + 7] === uv[0] && o.d[j + 8] === uv[1]) list.push(Array.from(o.d.slice(j, j + 17))); return list; };
    const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.002);
    const has = (b, coord) => { for (let i = 0; i < b.n; i++) if (same(b.m.slice(i * 16 + 12, i * 16 + 15), coord)) return true; return false; };
    const t = s.tableA, table = [t.x + TABLE_PIZZA[0], TABLE_PIZZA[1], t.z + TABLE_PIZZA[2]];
    const tableParty = () => V.guests.filter((g) => g.pool === 'tableA');
    focus(-5.9, 4); res.seats = tableParty().map((g) => { const a = world.guests.get(g.id); return a.wet === 1 && a.chair && Math.abs(a.y - TABLE_SEAT_Y) < 0.001; });
    res.bubbles = rect('bubble').filter((d) => Math.abs(d[0] - t.x) < 0.005 && Math.abs(d[2] - (t.z - 0.85)) < 0.005).map((d) => d[5]);
    res.badges = rect('badge').filter((d) => Math.abs(d[0] - t.x) < 0.005 && Math.abs(d[2] - (t.z - 0.85)) < 0.005).length;
    const [lead, ...others] = tableParty(), dish = lead.want.item;
    const flights = () => world.flights.all.filter((f) => f.on);
    world.events([{ e: 'pay', pool: 'tableA', amount: 92, tip: 22, x: lead.x, z: lead.z }, { e: 'serve', guest: lead.id, pid, item: dish }], V);
    const pizza = flights().find((f) => f.kind === 'serve'); res.servedTarget = same([pizza.x, pizza.y, pizza.z], table);
    res.paidTarget = flights().filter((f) => f.item === 'coin').every((f) => same([f.x, f.z, f.sx, f.sz], [t.pile.x, t.pile.z, t.x, t.z + TABLE_PIZZA[2]]));
    for (const q of [lead, ...others]) { q.want = null; q.st = 'happy'; }
    step(0.03); res.inAir = !has(B[dish], table); for (let i = 0; i < 8; i++) step(0.09); res.served = has(B[dish], table);
    for (const q of tableParty()) q.st = 'leave'; step(0.03); res.cleared = !has(B[dish], table);
    focus(3.8, 4.7); res.wet = V.guests.filter((g) => g.pool.startsWith('tub')).map((g) => { const a = world.guests.get(g.id); return a.wet === 1 && !a.chair && a.y > 0.2 && a.y < WATER_Y; });
    res.water = world.water.count; res.steam = world.steam.geometry.instanceCount; res.towels = B.towel.n; res.fly = B.gralha.m[13];
    const entrant = V.guests.find((g) => g.pool === 'tubA'), start = [...s.tubA.seats[entrant.seat]];
    entrant.z = s.tubA.z + 2.2; entrant.st = 'walk'; world.reset(); step(0.03); Object.assign(V.guests.find((g) => g.id === entrant.id), { z: s.tubA.z + start[1], st: 'wait' }); step(0.09); res.hop = world.guests.get(entrant.id).y;
    V.helpers = V.helpers.filter((h) => h.id !== 'h4'); Object.assign(V.helpers.find((h) => h.id === 'h3'), { x: -3.9, z: -4.2, ry: 0.4, moving: true, carry: [] });
    focus(-5.0, -4.5); res.walk = [B.cutia, B.gamba].every((b) => b.n === 1 && b.m[13] < 0.2);
    const oven = s.oven, bench = s.benchA, b = BENCH_BOARD;
    const events = [
      { e: 'pick', src: 'benchA', item: 'cruaMarguerita', pid }, { e: 'put', to: 'benchA', item: 'massa', pid },
      { e: 'pick', src: 'oven', item: 'pizzaMucarela', pid }, { e: 'put', to: 'oven', item: 'cruaMucarela', pid },
      { e: 'made', at: 'oven', item: 'pizzaMucarela' }, { e: 'made', at: 'benchA', item: 'cruaMarguerita' }, { e: 'toss', pid, items: ['cruaMarguerita'] },
    ];
    world.events(events, V);
    const [fromBench, toBench, fromOven, toOven, baked, toss] = flights(), at = (s, a) => [s.x + a[0], a[1], s.z + a[2]], from = (f) => [f.sx, f.sy, f.sz], to = (f) => [f.x, f.y, f.z];
    res.transfer = [same(from(fromBench), at(bench, b)), same(to(toBench), at(bench, b)), same(from(fromOven), at(oven, OVEN_SPOTS.out[3])),
      same(to(toOven), at(oven, OVEN_SPOTS.in[3])), same(from(baked), at(oven, OVEN_SPOTS.mouth)), same(to(baked), at(oven, OVEN_SPOTS.out[3])), Math.abs(toss.x - s.compost.x) < 0.26];
    step(0.02); return res;
  });
  assert.deepEqual(errors, []); assert.deepEqual(r.seats, [true, true, true]); assert.equal(r.bubbles.length, 1); assert.ok(Math.abs(r.bubbles[0] / 1.06 - 1.45) < 0.02); assert.equal(r.badges, 0);
  assert.ok(r.servedTarget && r.paidTarget && r.inAir && r.served && r.cleared, JSON.stringify(r)); assert.deepEqual(r.wet, Array(9).fill(true));
  assert.equal(r.water, 3); assert.equal(r.steam, 12); assert.equal(r.towels, 9, JSON.stringify(r)); assert.ok(r.fly > 1.08 && r.hop > 0.4 && r.walk, JSON.stringify(r));
  assert.deepEqual(r.transfer, [true, true, true, true, true, true, true]); await page.close();
});

test('savings change only at filled shares and all sculpted slices can be previewed; journeys release the farm', async () => {
  const { page, errors } = await open('webkit', 'forno-0');
  const r = await page.evaluate(() => {
    const cfg = PLACES.autumn, renderer = world.renderer, levels = [], steps = [], counts = [], before = [];
    const draw = (n, dt = 0.07) => { for (let i = 0; i < n; i++) step(dt); };
    const count = () => [renderer.info.memory.geometries, renderer.info.memory.textures, renderer.info.programs.length, world.scene.children.length];
    const info = () => [world.life.fornoStep, world.batches.forno.n, world.batches.fornoPiece.n];
    for (let i = 0; i <= 22; i++) { V = views['forno-' + i](); world.reset(); draw(1); levels.push(info()); }
    V = views['forno-0'](); delete V.previewForno; world.reset(); draw(1); before.push(info());
    const fill = Object.values(cfg.unlocks.forno.fills); let paid = 0;
    for (let i = 0; i < fill.length; i++) {
      paid += fill[i]; V.pads.forno = paid - 1; draw(1); const partial = info();
      V.pads.forno = paid; world.events([{ e: 'piece', id: 'forno', n: i + 1 }], V); draw(1);
      const changing = info(), at = world.batches.fornoPiece.m[13]; draw(10); steps.push({ partial, changing, at, still: info() });
    }
    V.pads.forno = cfg.unlocks.forno.cost; V.unlocked.forno = V.done = true; world.events([{ e: 'done' }], V); draw(46);
    const lit = world.look.dusk.value, glow = info(); V.time += 24; draw(1); const relit = world.look.dusk.value;
    V = views['autumn-full'](); world.reset(); draw(2); const initial = count(); let freed = 0, detached = 0, same = true, extraFreed = 0;
    for (let i = 0; i < 10; i++) {
      const land = world.land;
      if (world.place === 'autumn') for (const id of ['cart', 'longTable', 'giantPizza', 'endingPizza', 'lanternStrings']) world.batches[id].mesh.geometry.addEventListener('dispose', () => extraFreed++);
      for (const resource of [world.atlas.texture, world.water.geometry, world.place === 'autumn' ? world.batches.forno.mesh.geometry : world.batches.castle.mesh.geometry]) resource.addEventListener('dispose', () => freed++);
      V = i % 2 ? views['autumn-full']() : views['beach-late'](); world.setPlace(V.place, V.layouts); draw(2);
      counts.push(count()); if (!land.parent) detached++; same &&= renderer === world.renderer;
    }
    return { levels, steps, before, lit, glow, relit, counts, initial, same, freed, detached, extraFreed };
  });
  assert.deepEqual(errors, []); assert.deepEqual(r.levels, Array.from({ length: 23 }, (_, i) => [i, 1, 0])); assert.deepEqual(r.before, [[0, 1, 0]]);
  for (let i = 0; i < r.steps.length; i++) {
    const stage = (n) => Math.round(n * 21 / r.steps.length), s = r.steps[i];
    assert.deepEqual(s.partial, [stage(i), 1, 0]); assert.deepEqual(s.changing, [stage(i + 1), 1, 1]); assert.ok(s.at < -0.50); assert.deepEqual(s.still, [stage(i + 1), 1, 0]);
  }
  assert.equal(r.lit, 1); assert.deepEqual(r.glow, [22, 1, 0]); assert.equal(r.relit, 0); assert.ok(r.same); assert.equal(r.freed, 30); assert.equal(r.detached, 10); assert.equal(r.extraFreed, 25);
  // Program cache warming differs on the first round trip; subsequent visits retain nothing from their predecessors.
  for (let i = 2; i < r.counts.length; i++) assert.deepEqual(r.counts[i], r.counts[i % 2]);
  assert.ok(r.counts[1][0] <= r.initial[0]); assert.equal(r.counts[1][1], r.initial[1]); await page.close();
});

test('the whole farm and its ending stay within their own budgets, including shadows', async () => {
  const { page, errors } = await open('webkit', 'autumn-full');
  const result = await page.evaluate(() => {
    const bounds = PLACES.autumn.world, maxima = {};
    for (const phase of ['eat', 'order', 'bake', 'ending']) {
      V = views['autumn-full']();
      if (phase === 'order' || phase === 'bake') {
        const feast = views['feast-' + phase](); V.feasts = feast.feasts;
        V.guests = V.guests.filter((q) => q.pool !== 'festa').concat(feast.guests.filter((q) => q.pool === 'festa'));
      }
      V.unlocked.forno = true; world.reset(); step(0.02);
      if (phase === 'ending') { world.events([{ e: 'done', id: 'forno' }], V); V.time += 9; }
      const bySize = maxima[phase] = {};
      for (const [w, h] of [[390, 844], [844, 390], [1280, 720]]) {
        const result = bySize[`${w}x${h}`] = { calls: 0, triangles: 0 };
        world.resize(w, h, 1);
        for (let i = 0; i <= 7; i++) for (let j = 0; j <= 11; j++) {
          const x = bounds.minX + (bounds.maxX - bounds.minX) * i / 7, z = bounds.minZ + (bounds.maxZ - bounds.minZ) * j / 11;
          Object.assign(V.players.p1, { x, z }); Object.assign(V.players.p2, { x: Math.min(bounds.maxX, x + 1.2), z: Math.max(bounds.minZ, z - 1.4) });
          world.fresh = true; world.render(V, 0); const s = world.stats(); // fix the phase, not the camera, across the grid
          if (s.calls > result.calls) { result.calls = s.calls; result.callSpot = [x, z]; }
          if (s.triangles > result.triangles) { result.triangles = s.triangles; result.triangleSpot = [x, z]; }
        }
      }
    }
    return maxima;
  });
  console.log('worst farms', JSON.stringify(result)); assert.deepEqual(errors, []);
  for (const [phase, sizes] of Object.entries(result)) for (const r of Object.values(sizes)) {
    const ending = phase === 'ending';
    assert.ok(r.calls <= (ending ? 120 : 110) && r.triangles <= (ending ? 150000 : 130000) && r.calls > 42 && r.triangles > 45000, JSON.stringify({ phase, ...r }));
  }
  await page.close();
});

test('who arrives while a table is happy sees its pizza there', async () => {
  const { page, errors } = await open('webkit', 'autumn-full');
  const seen = await page.evaluate(() => {
    const group = V.guests.filter((g) => g.group), first = group.find((g) => g.want), all = group.filter((g) => g.group === first.group), item = first.want.item;
    for (const g of all) { g.st = 'happy'; g.want = null; } Object.assign(V.players.p1, { x: first.x, z: first.z + 3 }); const count = () => { world.reset(); step(0.03); return world.batches[item].n; }, without = count(); for (const g of V.guests) if (g.id === first.id) g.ate = item; return count() - without;
  });
  assert.deepEqual(errors, []); assert.equal(seen, 1); await page.close();
});

for (const engine of ['webkit', 'chromium']) test(`${engine}: the feast tells the order, walking, cooking, and sharing without text`, async () => {
  const { page, errors } = await open(engine, 'feast-order');
  const r = await page.evaluate(async () => {
    const { FEAST_PIZZA, FEAST_SEAT_Y, CART_TOP } = await import('/world/autumn-stations.js');
    const s = PLACES.autumn.stations.festa, B = world.batches, F = world.life.feast, out = {};
    const draw = (n = 1, dt = 0.10) => { for (let i = 0; i < n; i++) step(dt); };
    const at = (b, axis = 0) => b.m[12 + axis];
    const stamp = (layer, id) => {
      const uv = world.atlas.at[id].uv, a = [];
      for (let i = 0; i < layer.n * 17; i += 17) if (layer.d[i + 7] === uv[0] && layer.d[i + 8] === uv[1]) a.push([...layer.d.slice(i, i + 17)]);
      return a;
    };
    const overlay = (id) => stamp(world.overlay, id), ground = (id) => stamp(world.onGround, id);
    const focus = (x, z) => { Object.assign(V.players.p1, { x, z }); world.fresh = true; draw(); };
    const event = (...events) => world.events(events, V);
    const active = () => world.flights.all.filter((f) => f.on);
    const view = (id) => { V = views[id](); delete V.previewFeast; world.reset(); draw(); };
    const f = () => V.feasts.festa;
    const board = () => overlay('feastBoardTall')[0];
    view('feast-order');
    f().st = 'away'; f().need = {}; f().has = {}; draw(); out.away = [B.cart.n, B.giantPizza.n, overlay('feastBoardTall').length];
    view('feast-order'); f().has = {}; draw(); out.dough = [B.giantPizza.n, F.filled, B.giantPizza.m[5]];
    view('feast-order');
    const party = () => V.guests.filter((q) => q.pool === 'festa');
    const index = (id) => { const u = world.atlas.at[id].uv, o = world.overlay; let last = -1; for (let i = 0; i < o.n; i++) if (o.d[i * 17 + 7] === u[0] && o.d[i * 17 + 8] === u[1]) last = i; return last; };
    out.onTop = index('feastBoardTall') > index('bubble') && index('bubble') > 0;
    out.order = [!!board(), B.cart.n, B.cartWheel.n, B.giantPizza.n, F.filled, ...F.quarters];
    const boardStamps = (id) => overlay(id).filter((d) => d[0] === board()[0] && d[1] === board()[1]);
    out.wishes = ['massa', 'mussarela', 'tomate', 'banana', 'calabresa', 'cebola'].map((p) => boardStamps(p)[0][14]);
    out.counts = ['n1', 'n2', 'done'].map((p) => boardStamps(p).length);
    event({ e: 'bell', id: 'festa' }); draw(4); out.bell = overlay('bell').length;
    V.time += 3; draw(29); out.quiet = overlay('bell').length;
    let disposed = 0, before = B.giantPizza.mesh.geometry;
    before.addEventListener('dispose', () => disposed++);
    f().has.mussarela++; f().has.tomate++;
    event({ e: 'put', pid: 'p1', item: 'mussarela', to: 'festa' }); draw();
    const flying = active().find((p) => p.kind === 'festa'); out.put = [!!flying, flying?.to?.x, flying?.to?.y, F.filled];
    f().has.banana++; draw(4); out.landed = [F.filled, disposed, !!world.particles.rect.find((n) => n === 'puff'), at(B.giantPizza, 1) > CART_TOP[1]];
    const since = B.giantPizza.mesh.geometry; draw(6); out.reused = since === B.giantPizza.mesh.geometry;
    V.unlocked.calabresa = V.unlocked.banana = false;
    for (const item of ['banana', 'calabresa', 'cebola']) delete f().need[item];
    f().has.tomate = 2; draw(); out.earlyFlavours = [F.filled, ...F.quarters, overlay('feastBoard').length];
    view('feast-oven');
    const angle = (b) => Math.atan2(b.m[1], b.m[0]);
    const wheel = angle(B.cartWheel); f().x -= 0.45; draw(3); out.rollLeft = [Math.sin(angle(B.cartWheel) - wheel) > 0, ground('goCartLeft').length, ground('cartRing')[0][5], F.rolling > 0];
    draw(12); out.settles = F.rolling < 0.01;
    const near = ground('cartRing')[0][12];
    for (const pid in V.players) V.players[pid].z = 3.7; draw(); out.ringChanges = ground('cartRing')[0][12] < near;
    view('feast-table'); const wheelRight = angle(B.cartWheel); f().x += 0.38; draw(4);
    out.rollRight = [Math.sin(angle(B.cartWheel) - wheelRight) < 0, ground('goCart').length, overlay('feastBoardTall').length, ...F.quarters];
    view('feast-bake');
    const ring = () => overlay('ring').find((d) => d[0] === Math.fround(f().x) && Math.abs(d[1] - 1.94) < 0.01);
    out.bake = [at(B.cart), F.heat, ring()?.[15]];
    f().p = 0.9; draw(); out.ring = ring()?.[15];
    before = B.giantPizza.mesh.geometry;
    f().st = 'toTable'; event({ e: 'made', at: 'festa', item: 'pizzaGigante' }); draw();
    out.baked = [before !== B.giantPizza.mesh.geometry, F.heat > 0, !!world.particles.rect.find((n) => n === 'spark')];
    view('feast-order'); focus(s.x, -5);
    out.seats = party().map((q) => { const a = world.guests.get(q.id); return a.wet === 1 && a.chair && Math.abs(a.y - FEAST_SEAT_Y) < 0.001; });
    out.bigBubble = overlay('bubble').filter((d) => d[0] === Math.fround(s.x) && Math.abs(d[2] - s.z + 0.5) < 0.01).length;
    out.vines = B.longTable.b[1];
    const enter = party()[5]; enter.z = s.z + 2; enter.st = 'walk'; world.reset(); draw();
    Object.assign(party()[5], { z: s.z + s.seats[5][1], st: 'sit' }); draw(2); out.hop = world.guests.get(enter.id).y;
    f().st = 'eat'; f().x = s.cart.table; Object.assign(f().has, f().need);
    for (const q of party()) { q.st = 'happy'; q.want = null; } party()[0].ate = 'pizzaGigante';
    event({ e: 'feast', id: 'festa', amount: 195 }, { e: 'pay', pool: 'festa', amount: 195, tip: 30 }); draw(4);
    const coins = active().filter((p) => p.item === 'coin');
    out.pay = [coins.length, coins.every((p) => p.x === s.pile.x && p.z === s.pile.z), overlay('heart').length, overlay('paper').length];
    world.reset(); draw(); out.welcome = [B.giantPizza.n, at(B.giantPizza), at(B.giantPizza, 1), at(B.giantPizza, 2), B.giantPizza.m[5], FEAST_PIZZA];
    delete V.feasts; draw(); out.missing = [B.cart.n, B.giantPizza.n, B.longTable.n];
    return out;
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(r.away, [1, 0, 0]); assert.deepEqual(r.dough, [1, 0, Math.fround(0.72)]);
  assert.deepEqual(r.order, [true, 1, 2, 1, 1, 'Mucarela', null, null, null]); assert.ok(r.onTop, 'no order of another table covers what the cart still needs');
  assert.equal(r.wishes[0], Math.fround(0.65)); assert.deepEqual(r.wishes.slice(1), [1, 1, 1, 1, 1]);
  assert.deepEqual(r.counts, [1, 4, 1]); assert.equal(r.bell, 1); assert.equal(r.quiet, 0);
  assert.deepEqual(r.put, [true, -1, 0.78, 1]); assert.deepEqual(r.landed, [2, 1, true, true]); assert.ok(r.reused);
  assert.deepEqual(r.earlyFlavours, [4, 'Mucarela', 'Marguerita', 'Mucarela', 'Marguerita', 1]);
  assert.ok(r.rollLeft[0] && r.rollLeft[1] > 0 && r.rollLeft[2] === Math.fround(4.4) && r.rollLeft[3] && r.settles && r.ringChanges, JSON.stringify(r));
  assert.ok(r.rollRight[0] && r.rollRight[1] > 0 && !r.rollRight[2]); assert.deepEqual(r.rollRight.slice(3), ['Mucarela', 'Marguerita', 'Banana', 'Calabresa']);
  assert.deepEqual(r.bake, [Math.fround(-6.6), 1, Math.fround(1.65)]); assert.ok(r.ring > r.bake[2]); assert.deepEqual(r.baked, [true, true, true]);
  assert.deepEqual(r.seats, Array(6).fill(true)); assert.equal(r.bigBubble, 1); assert.ok(r.vines > 1 && r.hop > 0.5);
  assert.equal(r.pay[0], 6); assert.ok(r.pay[1] && r.pay[2] >= 6 && r.pay[3] >= 14);
  assert.deepEqual(r.welcome.slice(0, 5), [1, Math.fround(5.6), Math.fround(r.welcome[5][1]), Math.fround(-2.6 + r.welcome[5][2]), Math.fround(0.62)]);
  assert.deepEqual(r.missing, [0, 0, 1]); await page.close();
});

test('four-part boards fit the bench; onion greens, banana bunches, sausage and the other new stations use their own art', async () => {
  const { page, errors } = await open('webkit', 'autumn-full');
  const r = await page.evaluate(() => {
    const B = world.batches, out = {};
    const focus = (x, z) => { Object.assign(V.players.p1, { x, z, carry: [] }); world.reset(); step(0.02); };
    const at = world.atlas.at, o = world.overlay;
    const board = () => {
      for (let j = 0; j < o.n * 17; j += 17) if (o.d[j + 7] === at.benchBoardTall.uv[0] && o.d[j + 8] === at.benchBoardTall.uv[1]) return o.d[j + 5];
      return 0;
    };
    focus(4.5, 7.5);
    out.calabresa = [board(), B.benchCalabresa.n, B.benchCebola.n, B.onionBed.n, B.cebola.n, B.smokehouse.n, B.calabresa.n];
    V.benches.benchB = { for: 'pizzaBanana', has: ['massa', 'banana'], out: null }; step(0.03); out.banana = [B.bananaTree.n, B.benchBanana.n, B.banana.n];
    focus(-6.6, 8.3); out.dairy2 = Array.from({ length: B.dairy.n }, (_, i) => B.dairy.m[i * 16 + 14]).includes(Math.fround(7.6));
    focus(2.8, -13.2); out.pool = [B.table.n, B.tub.n];
    out.bed = world.models.onions !== world.models.tomatoes && B.bed.mesh.geometry.uuid !== B.onionBed.mesh.geometry.uuid;
    return out;
  });
  assert.deepEqual(errors, []);
  assert.ok(r.calabresa[0] > 1.8 && r.calabresa[0] <= 2.2); assert.deepEqual(r.calabresa.slice(1), [4, 4, 1, 6, 1, 6]);
  assert.deepEqual(r.banana, [1, 4, 6]); assert.equal(r.dairy2, true); assert.deepEqual(r.pool, [2, 1]); assert.ok(r.bed); await page.close();
});

test('the warm ending holds, walking releases the camera, and a later welcome keeps only the lights', async () => {
  const { page, errors } = await open('webkit', 'autumn-full');
  const r = await page.evaluate(() => {
    const out = {}, B = world.batches, at = world.atlas.at, oven = PLACES.autumn.stations.forno, F = world.life.feast;
    const focus = (x, z) => { Object.assign(V.players.p1, { x, z }); world.fresh = true; step(0.02); };
    const light = () => {
      const g = world.onGround;
      for (let i = 0; i < g.n * 17; i += 17) if (g.d[i + 7] === at.puff.uv[0] && g.d[i + 8] === at.puff.uv[1] && g.d[i + 1] > 3.2 && g.d[i + 15] < 0) return g.d[i + 14];
      return 0;
    };
    const fireflies = () => {
      const g = world.onGround; let n = 0;
      for (let i = 0; i < g.n * 17; i += 17) if (g.d[i + 7] === at.firefly.uv[0] && g.d[i + 8] === at.firefly.uv[1]) n++;
      return n;
    };
    focus(-1, -10);
    const before = world.at.z, geometry = B.endingPizza.mesh.geometry;
    world.events([{ e: 'done', id: 'forno' }], V); V.time += 3.6;
    for (let i = 0; i < 12; i++) step(0.07);
    out.ovenView = [before, world.at.z, world.look.dusk.value, B.endingPizza.n, B.forno.n, B.forno.a[0], fireflies(), light()];
    Object.assign(V.players.p1, { moving: true });
    for (let i = 0; i < 8; i++) step(0.06);
    out.walk = [F.lookAway, world.at.z];
    V.time += 15; focus(oven.x, oven.z); out.hold = world.look.dusk.value;
    V.time += 9; step(0.03); out.after = [world.look.dusk.value, B.endingPizza.n, B.lanternStrings.n, light(), B.endingPizza.mesh.geometry === geometry];
    world.reset(); step(0.03); out.welcome = [world.look.dusk.value, B.endingPizza.n, B.lanternStrings.n, light()];
    V.done = false; delete V.unlocked.forno; step(0.03); out.earlier = light();
    delete V.unlocked.luzes; step(0.03); out.noLights = B.lanternStrings.n;
    return out;
  });
  assert.deepEqual(errors, []);
  assert.ok(r.ovenView[0] < -9 && r.ovenView[1] > 8); assert.deepEqual(r.ovenView.slice(2, 5), [1, 1, 1]);
  assert.ok(r.ovenView[5] > 0.45 && r.ovenView[6] > 7 && r.ovenView[7] > 0.7);
  assert.ok(r.walk[0] && r.walk[1] < -6); assert.equal(r.hold, 1);
  assert.deepEqual(r.after.slice(0, 3), [0, 0, 1]); assert.ok(r.after[4]); assert.deepEqual(r.welcome, r.after.slice(0, 4));
  assert.ok(r.welcome[3] > r.earlier && r.earlier > 0); assert.equal(r.noLights, 0); await page.close();
});
