import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// Resolve the same vendored modules as the browser import map, without a browser or GPU.
const hooks = registerHooks({ resolve(id, ctx, next) {
  const file = id === 'three' ? 'three.min.js' : id.startsWith('three/addons/') ? id.slice(6) : null;
  return next(file ? new URL(`../client/vendor/${file}`, import.meta.url).href : id, ctx);
} });
const [THREE, { AUTUMN_MODELS, AUTUMN_SLOTS, TUB_SEATS, WATER_Y, tubGeometry, TABLE_SEATS, TABLE_SEAT_Y, TABLE_PIZZA, forno, FORNO_MOUTH }, { BONE }] = await Promise.all([
  import('three'), import('../client/world/autumn-stations.js'), import('../client/world/kit.js'),
]).finally(() => hooks.deregister());

const EPS = 0.0001;
// Footprints in docs/AUTUMN.md. Trees may overhang only with their high branches and leaves.
const specs = {
  vine: { w: 1.8, d: 1.2, triangles: 700, rig: true, crown: 1.26, maxCrown: 2.2 },
  araucaria: { w: 1.4, d: 1.4, triangles: 700, rig: true, crown: 2.37, maxCrown: 3.6 },
  tub: { w: 3.8, d: 3.0, triangles: 500, rig: false },
  table: { w: 3.6, d: 2.6, triangles: 500, rig: false },
  forno: { w: 2.4, d: 2.2, triangles: 1100, rig: true },
};
const triangles = (g) => g.index.count / 3;
const points = (g) => {
  const p = g.attributes.position;
  return Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)]);
};
const geometry = Object.fromEntries(Object.entries(AUTUMN_MODELS).map(([id, [make]]) => [id, make()]));
const grid = (v) => Math.round(v * 1e5) / 1e5;

function fits(id, g, { w, d, crown, maxCrown }) {
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  assert.ok(min.y >= -EPS, `${id} goes below ground to ${min.y}`);
  const ps = points(g);
  for (const [x, y, z] of ps) {
    if (crown && y >= crown) {
      assert.ok(Math.abs(x) <= maxCrown / 2 && Math.abs(z) <= maxCrown / 2, `${id} has an overlarge crown at ${[x, y, z]}`);
    } else {
      assert.ok(Math.abs(x) <= w / 2 + EPS && Math.abs(z) <= d / 2 + EPS, `${id} leaves its solid at ${[x, y, z]}`);
    }
  }
  return max.y;
}

test('station catalogue matches the autumn contract', () => {
  assert.deepEqual(Object.keys(AUTUMN_MODELS).sort(), Object.keys(specs).sort());
  assert.equal(AUTUMN_MODELS.forno[0], forno);
  assert.deepEqual(Object.keys(AUTUMN_SLOTS).sort(), ['araucaria', 'vine']);
});

for (const [id, spec] of Object.entries(specs)) test(`${id} is one grounded, budgeted mesh with shadow details`, (t) => {
  const g = geometry[id], expected = { position: 3, color: 3, normal: 3, aTint: 1, ...(spec.rig && { aRig: 4 }) };
  assert.equal(AUTUMN_MODELS[id][1], spec.rig);
  assert.deepEqual(Object.keys(g.attributes).sort(), Object.keys(expected).sort());
  assert.equal(g.groups.length, 0, 'all parts share a single material');
  const n = g.attributes.position.count;
  for (const [name, size] of Object.entries(expected)) {
    const a = g.attributes[name];
    assert.ok(a.array instanceof Float32Array && !a.normalized && a.array.every(Number.isFinite), name);
    assert.equal(a.count, n, name); assert.equal(a.itemSize, size, name);
  }
  assert.ok(g.index.array.every((i) => i >= 0 && i < n), 'valid indices');
  assert.ok(Number.isInteger(triangles(g)) && triangles(g) > 0 && triangles(g) <= spec.triangles, `${triangles(g)} / ${spec.triangles}`);
  assert.ok(g.userData.casting > 0 && g.userData.casting < g.index.count && g.userData.casting % 3 === 0, 'small parts do not cast');
  assert.ok(fits(id, g, spec) > 0.75);
  assert.ok(Math.abs(g.boundingBox.min.y) < 0.015, 'on the ground');
  if (spec.crown) assert.ok(points(g).some(([x, y, z]) => y > spec.crown && (Math.abs(x) > spec.w / 2 || Math.abs(z) > spec.d / 2)), 'crown overhangs its stand');
  if (id !== 'forno' && spec.rig) assert.ok(Array.from({ length: n }, (_, i) => g.attributes.aRig.getX(i)).includes(BONE.frond), 'the leaves can sway');
  t.diagnostic(`${triangles(g)} / ${spec.triangles} triangles (${g.userData.casting / 3} cast shadows)`);
});

test('trees have five or six spaced, model-local goods slots with attached stems', () => {
  for (const [id, slots] of Object.entries(AUTUMN_SLOTS)) {
    const minGap = 0.36, vertices = points(geometry[id]);
    assert.ok(slots.length >= 5 && slots.length <= 6);
    for (const [i, slot] of slots.entries()) {
      assert.equal(slot.length, 3); assert.ok(slot.every(Number.isFinite));
      const [x, y, z] = slot, top = y + (id === 'vine' ? 0.32 : 0.27);
      assert.ok(y > 0.9 && y < geometry[id].boundingBox.max.y - 0.2);
      assert.ok(Math.abs(x) < specs[id].maxCrown / 2 && Math.abs(z) < specs[id].maxCrown / 2);
      assert.ok(vertices.some(([u, v, w]) => Math.hypot(x - u, top - v, z - w) < 0.045), `${id}/${i} does not hang from a stem`);
      for (const [u, v, w] of slots.slice(i + 1)) assert.ok(Math.hypot(x - u, y - v, z - w) >= minGap, `${id}/${i} bumps another good`);
    }
  }
});

function hit(geometry, origin, direction = [0, -1, 0]) {
  const mesh = new THREE.Mesh(geometry), ray = new THREE.Raycaster(new THREE.Vector3(...origin), new THREE.Vector3(...direction));
  return ray.intersectObject(mesh)[0];
}

const GUEST_R = 0.375;
const ring = (x, z) => Array.from({ length: 12 }, (_, i) => [x + GUEST_R * Math.cos(i * Math.PI / 6), z + GUEST_R * Math.sin(i * Math.PI / 6)]);
for (const [id, seats] of [['tub', TUB_SEATS], ['table', TABLE_SEATS]]) test(`${id} has three separated seats with room for their guests`, () => {
  const solid = specs[id];
  assert.equal(seats.length, 3);
  for (const [i, seat] of seats.entries()) {
    assert.equal(seat.length, 2); assert.ok(seat.every(Number.isFinite));
    const [x, z] = seat;
    assert.ok(Math.abs(x) + GUEST_R <= solid.w / 2 && Math.abs(z) + GUEST_R <= solid.d / 2);
    for (const [u, v] of seats.slice(i + 1)) assert.ok(Math.hypot(x - u, z - v) >= GUEST_R * 2 + 0.06);
    if (id === 'table') {
      const stool = hit(geometry.table, [x, 2, z]);
      assert.ok(stool && Math.abs(stool.point.y - TABLE_SEAT_Y) < EPS, `seat ${i} rests on a stool`);
      for (const [u, v] of ring(x, z)) {
        const surface = hit(geometry.table, [u, 2, v]);
        assert.ok(!surface || surface.point.y < TABLE_PIZZA[1] - 0.14, `seat ${i} touches the table top`);
      }
    }
  }
});

test('tub water lives level inside the staves, covers the guests, and leaves the step dry', () => {
  const water = tubGeometry(), ps = points(water);
  assert.ok(ps.every(([x, y, z]) => Math.abs(y) < EPS && Math.abs(x) < specs.tub.w / 2 && Math.abs(z) < specs.tub.d / 2), 'flat and within the solid');
  const n = water.attributes.normal;
  assert.ok(Array.from({ length: n.count }, (_, i) => n.getY(i)).every((y) => y > 1 - EPS), 'always faces up');
  for (const [x, z] of TUB_SEATS) for (const [u, v] of ring(x, z)) assert.ok(hit(water, [u, 1, v]), `no water at ${[u, v]}`);
  const inside = hit(geometry.tub, [0, 3, 0]);
  assert.ok(inside && inside.point.y < WATER_Y - 0.3, 'there is a barrel floor under the water');
  assert.ok(geometry.tub.boundingBox.max.y > WATER_Y + 0.1, 'the rim sits above the water');
  assert.ok(hit(geometry.tub, [0.15, 1, 1.29]).point.y < WATER_Y - 0.3 && !hit(water, [0.15, 1, 1.29]), 'the front step has no water');
});

test('the pizza rests on the cloth; the oven mouth faces +z and is recessed', () => {
  const [x, y, z] = TABLE_PIZZA;
  const center = hit(geometry.table, [x, 2, z]);
  assert.ok(center && y >= center.point.y && y - center.point.y < 0.02, 'pizza rests on the cloth');
  const [u, v, w] = FORNO_MOUTH;
  const door = hit(geometry.forno, [u, v, 3], [0, 0, -1]);
  assert.ok(door && w - door.point.z > 0.07 && w - door.point.z < 0.20, 'mouth faces forwards, with a back wall behind the opening');
});

// Comparing coloured/rigged triangles (not just counts or a vertex-array prefix) also checks the cut between
// the standing part and the animated piece when Builder sorts the casting polygons before the details.
function surfaces(g, start = 0, end = g.index.count) {
  const { index, attributes: { position: p, color: c, normal: n, aRig: rig } } = g;
  const vertex = (i) => [p.getX(i), p.getY(i), p.getZ(i), c.getX(i), c.getY(i), c.getZ(i), n.getX(i), n.getY(i), n.getZ(i), rig.getX(i)].map(grid).join(',');
  const keys = [];
  for (let i = start; i < end; i += 3) keys.push([index.getX(i), index.getX(i + 1), index.getX(i + 2)].map(vertex).join('|'));
  return keys;
}

test('all 21 build pieces and the finish add exactly their animated slice to the standing oven', () => {
  const stage = (n, heap = false) => forno(0, n, heap);
  const base = stage(0), heap = stage(0, true);
  assert.ok(triangles(heap) > triangles(base), 'the initial mound appears on request');
  assert.deepEqual(surfaces(heap).slice(0, base.index.count / 3), surfaces(base), 'the mound leaves the base in place');
  fits('initial mound', heap, specs.forno);
  assert.equal(triangles(forno(0, 0, false, false)), 0, 'base can be disabled even at zero');
  let standing = base;
  for (let n = 1; n <= 22; n++) {
    const next = stage(n), piece = forno(n - 1, n, false, false), shade = (g) => g.userData.casting;
    assert.ok(triangles(piece) > 0 && triangles(next) <= specs.forno.triangles, `stage ${n}`);
    fits(`forno ${n}`, next, specs.forno);
    assert.deepEqual(surfaces(next).sort(), [...surfaces(standing), ...surfaces(piece)].sort(), `stage ${n} adds exactly its piece`);
    assert.deepEqual(surfaces(next, 0, shade(next)).sort(), [...surfaces(standing, 0, shade(standing)), ...surfaces(piece, 0, shade(piece))].sort(), `shadow at stage ${n}`);
    standing = next;
  }
  assert.deepEqual(surfaces(standing), surfaces(geometry.forno), 'default model includes the finish');
  assert.deepEqual(surfaces(forno(0, 22, false, false)).sort(), [...surfaces(forno(0, 13, false, false)), ...surfaces(forno(13, 22))].sort(), 'several coins may fill several pieces at once');
});
