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

test('late garden stays inside the budget wherever the player stands, shadow pass included', async () => {
  const { page, errors } = await open('webkit', 'view=late&run=0');
  const worst = await page.evaluate(() => {
    const w = { calls: 0, triangles: 0 };
    for (const [cw, ch] of [[390, 844], [844, 390], [1280, 720]]) { world.resize(cw, ch, 1); for (let x = -7; x <= 7; x += 3.5) for (let z = -16; z <= 11; z += 4.5) { V.players.p1.x = x; V.players.p1.z = z; world.setLocal(null); world.setLocal('p1'); step(0.02); const s = world.stats(); w.calls = Math.max(w.calls, s.calls); if (s.triangles > w.triangles) { w.triangles = s.triangles; w.at = [cw, x, z]; } } }
    return w;
  });
  console.log('worst view', JSON.stringify(worst)); assert.deepEqual(errors, []); assert.ok(worst.calls <= 120, 'calls ' + worst.calls); assert.ok(worst.triangles <= 150000, 'triangles ' + worst.triangles); await page.close();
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
    return { ...world.stats(), actors: world.actors.size, programs: world.renderer.info.programs.length, children: world.scene.children.length };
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
