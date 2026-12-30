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
    V.helpers.push({ id: 'gamba', role: 'waiter', x: -3.9, z: -4.2, ry: 0.4, moving: true, carry: [] });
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
  assert.ok(r.servedTarget && r.paidTarget && r.inAir && r.served && r.cleared, JSON.stringify(r)); assert.deepEqual(r.wet, [true, true, true, true, true, true]);
  assert.equal(r.water, 2); assert.equal(r.steam, 8); assert.equal(r.towels, 6); assert.ok(r.fly > 1.08 && r.hop > 0.4 && r.walk, JSON.stringify(r));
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
    V.pads.forno = cfg.unlocks.forno.cost; V.unlocked.forno = V.done = true; world.events([{ e: 'done' }], V); draw(28);
    const lit = world.look.dusk.value, glow = info(); draw(128, 0.1); const relit = world.look.dusk.value;
    V = views['autumn-full'](); world.reset(); draw(2); const initial = count(); let freed = 0, detached = 0, same = true;
    for (let i = 0; i < 10; i++) {
      const land = world.land;
      for (const resource of [world.atlas.texture, world.water.geometry, world.place === 'autumn' ? world.batches.forno.mesh.geometry : world.batches.castle.mesh.geometry]) resource.addEventListener('dispose', () => freed++);
      V = i % 2 ? views['autumn-full']() : views['beach-late'](); world.setPlace(V.place, V.layouts); draw(2);
      counts.push(count()); if (!land.parent) detached++; same &&= renderer === world.renderer;
    }
    return { levels, steps, before, lit, glow, relit, counts, initial, same, freed, detached };
  });
  assert.deepEqual(errors, []); assert.deepEqual(r.levels, Array.from({ length: 23 }, (_, i) => [i, 1, 0])); assert.deepEqual(r.before, [[0, 1, 0]]);
  for (let i = 0; i < r.steps.length; i++) {
    const stage = (n) => Math.round(n * 21 / r.steps.length), s = r.steps[i];
    assert.deepEqual(s.partial, [stage(i), 1, 0]); assert.deepEqual(s.changing, [stage(i + 1), 1, 1]); assert.ok(s.at < -0.50); assert.deepEqual(s.still, [stage(i + 1), 1, 0]);
  }
  assert.equal(r.lit, 1); assert.deepEqual(r.glow, [22, 1, 0]); assert.equal(r.relit, 0); assert.ok(r.same); assert.equal(r.freed, 30); assert.equal(r.detached, 10);
  // Program cache warming differs on the first round trip; subsequent visits retain nothing from their predecessors.
  for (let i = 2; i < r.counts.length; i++) assert.deepEqual(r.counts[i], r.counts[i % 2]);
  assert.ok(r.counts[1][0] <= r.initial[0]); assert.equal(r.counts[1][1], r.initial[1]); await page.close();
});

test('the heaviest farm stays under 105 calls and 135k triangles at phone and desktop sizes including shadows', async () => {
  const { page, errors } = await open('webkit', 'autumn-full');
  const result = await page.evaluate(() => {
    const bySize = {};
    for (const [w, h] of [[390, 844], [844, 390], [1280, 720]]) {
      const result = bySize[`${w}x${h}`] = { calls: 0, triangles: 0 }, bounds = PLACES.autumn.world;
      world.resize(w, h, 1);
      for (let i = 0; i <= 7; i++) for (let j = 0; j <= 11; j++) {
        const x = bounds.minX + (bounds.maxX - bounds.minX) * i / 7, z = bounds.minZ + (bounds.maxZ - bounds.minZ) * j / 11;
        Object.assign(V.players.p1, { x, z }); Object.assign(V.players.p2, { x: Math.min(bounds.maxX, x + 1.2), z: Math.max(bounds.minZ, z - 1.4) });
        world.setLocal(null); world.setLocal('p1'); step(0.02); const s = world.stats();
        if (s.calls > result.calls) { result.calls = s.calls; result.callSpot = [x, z]; }
        if (s.triangles > result.triangles) { result.triangles = s.triangles; result.triangleSpot = [x, z]; }
      }
    }
    return bySize;
  });
  console.log('worst farms', JSON.stringify(result)); assert.deepEqual(errors, []);
  for (const r of Object.values(result)) assert.ok(r.calls <= 105 && r.triangles <= 135000 && r.calls > 42 && r.triangles > 45000, JSON.stringify(r));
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
