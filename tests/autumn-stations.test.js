import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// Resolve the same vendored modules as the browser import map, without a browser or GPU.
const hooks = registerHooks({ resolve(id, ctx, next) {
  const file = id === 'three' ? 'three.min.js' : id.startsWith('three/addons/') ? id.slice(6) : null;
  return next(file ? new URL(`../client/vendor/${file}`, import.meta.url).href : id, ctx);
} });
const [THREE, { AUTUMN_MODELS, AUTUMN_SLOTS, TUB_SEATS, WATER_Y, tubGeometry, TABLE_SEATS, TABLE_SEAT_Y, TABLE_PIZZA, forno, FORNO_MOUTH,
  FEAST_SEATS, FEAST_SEAT_Y, FEAST_PIZZA, CART_TOP, CART_WHEELS, CART_WHEEL_R, giantPizza, lanternStrings, LANTERN_BULBS }, { BONE }] = await Promise.all([
  import('three'), import('../client/world/autumn-stations.js'), import('../client/world/kit.js'),
]).finally(() => hooks.deregister());

const EPS = 0.0001;
// Footprints in docs/AUTUMN.md. Trees may overhang only with their high branches and leaves.
const specs = {
  vine: { w: 1.8, d: 1.2, triangles: 700, rig: true, crown: 1.26, maxCrown: 2.2 },
  araucaria: { w: 1.4, d: 1.4, triangles: 700, rig: true, crown: 2.37, maxCrown: 3.6 },
  tub: { w: 3.8, d: 3.0, triangles: 500, rig: false },
  table: { w: 3.6, d: 2.6, triangles: 500, rig: false },
  longTable: { w: 5.6, d: 1.8, triangles: 1500, rig: true, crown: 1.6, overhang: 0.15 },
  cart: { w: 2.15, d: 1.71, triangles: 290, rig: true, raised: true },
  cartWheel: { w: 0.85, d: 0.13, triangles: 160, rig: false, localY: CART_WHEEL_R },
  bananaTree: { w: 1.4, d: 1.4, triangles: 700, rig: true, crown: 1.8, maxCrown: 2.8 },
  forno: { w: 2.4, d: 2.2, triangles: 1100, rig: true },
};
const triangles = (g) => g.index.count / 3;
const points = (g) => {
  const p = g.attributes.position;
  return Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)]);
};
const geometry = Object.fromEntries(Object.entries(AUTUMN_MODELS).map(([id, [make]]) => [id, make()]));
const grid = (v) => Math.round(v * 1e5) / 1e5;

function fits(id, g, { w, d, crown, maxCrown, overhang, localY = 0 }) {
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  assert.ok(min.y >= -localY - EPS, `${id} goes below ground to ${min.y}`);
  const ps = points(g);
  for (const [x, y, z] of ps) {
    if (crown && y >= crown) {
      assert.ok(Math.abs(x) <= (maxCrown / 2 || w / 2 + overhang) + EPS && Math.abs(z) <= (maxCrown / 2 || d / 2 + overhang) + EPS, `${id} has an overlarge crown at ${[x, y, z]}`);
    } else {
      assert.ok(Math.abs(x) <= w / 2 + EPS && Math.abs(z) <= d / 2 + EPS, `${id} leaves its solid at ${[x, y, z]}`);
    }
  }
  return max.y;
}

test('station catalogue matches the autumn contract', () => {
  assert.deepEqual(Object.keys(AUTUMN_MODELS).sort(), Object.keys(specs).sort());
  assert.equal(AUTUMN_MODELS.forno[0], forno);
  assert.deepEqual(Object.keys(AUTUMN_SLOTS).sort(), ['araucaria', 'bananaTree', 'vine']);
});

for (const [id, spec] of Object.entries(specs)) test(`${id} is one budgeted mesh with shadow details and the correct origin`, (t) => {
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
  const height = fits(id, g, spec);
  if (spec.localY) assert.ok(Math.abs(height - spec.localY) < EPS, 'turns around a centred axis');
  else assert.ok(height > 0.75);
  if (!spec.raised) assert.ok(Math.abs(g.boundingBox.min.y + (spec.localY || 0)) < 0.015, 'on the ground');
  if (spec.crown) assert.ok(points(g).some(([x, y, z]) => y > spec.crown && (Math.abs(x) > spec.w / 2 || Math.abs(z) > spec.d / 2)), 'crown overhangs its stand');
  if (spec.crown && spec.rig) assert.ok(Array.from({ length: n }, (_, i) => g.attributes.aRig.getX(i)).includes(BONE.frond), 'the leaves can sway');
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
  const mesh = new THREE.Mesh(geometry), ray = new THREE.Raycaster(new THREE.Vector3(...origin), new THREE.Vector3(...direction).normalize());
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

const VIEW = [0, -Math.sin(52 * Math.PI / 180), -Math.cos(52 * Math.PI / 180)];
function visible(g, p) {
  const distance = 4, obstruction = hit(g, p.map((v, i) => v - VIEW[i] * distance), VIEW);
  return !obstruction || obstruction.distance >= distance - 0.01;
}

test('the long table seats six, with their bodies, faces and order bubbles clear', () => {
  const g = geometry.longTable;
  assert.deepEqual(FEAST_SEATS, [[-2.25, -0.55], [-1.35, -0.55], [-0.45, -0.55], [0.45, -0.55], [1.35, -0.55], [2.25, -0.55]]);
  assert.equal(FEAST_SEAT_Y, 0.40);
  assert.ok(g.boundingBox.max.y > 2.4 && g.boundingBox.max.y < 2.8);
  for (const [x, z] of FEAST_SEATS) {
    const seat = hit(g, [x, 2.08, z]);
    assert.ok(seat && Math.abs(seat.point.y - FEAST_SEAT_Y) < EPS);
    for (const [u, v] of [[x, z], ...ring(x, z)]) {
      const surface = hit(g, [u, FEAST_SEAT_Y + 1.4, v]);
      assert.ok(!surface || surface.point.y <= FEAST_SEAT_Y + EPS, `clear above the bench at ${[u, v]}`);
    }
    for (const dx of [-0.18, 0, 0.18]) for (const [y, ahead] of [[1.49, 0.23], [1.71, 0.20], [2.06, 0]])
      assert.ok(visible(g, [x + dx, y, z + ahead]), `camera sees the guest or order at ${[x + dx, y, z + ahead]}`);
  }
});

test('the long table has a clear 1.4 m serving area; the cart deck holds the scaled board', () => {
  const [px, py, pz] = FEAST_PIZZA;
  assert.equal(px, 0); assert.ok(pz > 0.25 && pz < 0.45);
  for (const x of [-0.699, -0.35, 0, 0.35, 0.699]) for (const dz of [-0.47, -0.25, 0, 0.25, 0.47]) {
    const p = hit(geometry.longTable, [x, 3, pz + dz]);
    assert.ok(p && py >= p.point.y - EPS && py - p.point.y < 0.025, `clear table at ${[x, pz + dz]}`);
  }
  assert.ok(visible(geometry.longTable, [px, py + 0.14, pz]), 'the pergola does not hide the pizza');
  assert.deepEqual(CART_TOP, [0, 0.78, 0]);
  for (const r of [0, 0.81]) for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8, p = hit(geometry.cart, [r * Math.cos(a), 2, r * Math.sin(a)]);
    assert.ok(p && Math.abs(p.point.y - CART_TOP[1]) < 0.004, 'flat, round deck');
  }
});

test('the cart has two grounded wheels centred on one z axle, with open rims and room under the frame', () => {
  const cart = geometry.cart, wheel = geometry.cartWheel, [a, b] = CART_WHEELS;
  assert.equal(CART_WHEELS.length, 2);
  assert.deepEqual(a.slice(0, 2), b.slice(0, 2)); assert.equal(a[2], -b[2]);
  assert.ok(a[2] > 0.7 && a[2] < 0.9);
  assert.ok(Math.abs(wheel.boundingBox.min.y + a[1]) < EPS);
  assert.ok(triangles(cart) + 2 * triangles(wheel) <= 600);
  assert.ok(cart.boundingBox.min.y > 0.2, 'not a solid box reaching the ground');
  assert.ok(cart.boundingBox.min.x < -0.99 && cart.boundingBox.max.x > 0.99, 'handles at both ends');
  const gaps = Array.from({ length: 20 }, (_, i) => i * Math.PI / 10).filter((t) => !hit(wheel,
    [Math.cos(t) * 0.24, Math.sin(t) * 0.24, 0.5], [0, 0, -1]));
  assert.ok(gaps.length >= 7, 'light through the spokes');
});

test('the banana tree has six reachable and visible hands under its swaying crown', () => {
  const g = geometry.bananaTree, slots = AUTUMN_SLOTS.bananaTree;
  assert.equal(slots.length, 6);
  assert.ok(g.boundingBox.max.y > 2.75 && g.boundingBox.max.y < 3.05);
  assert.ok(new Set(points(g).map(([x, y]) => y < EPS && Math.round(x * 10)).filter((x) => x !== false)).size >= 6, 'separate layered stem bases');
  for (const [x, y, z] of slots) {
    assert.ok(y >= 1.2 && y <= 1.9 && z > 0.32);
    assert.ok(visible(g, [x, y + 0.065, z + 0.025]), `bananas remain in sight at ${[x, y, z]}`);
  }
});

test('the giant pizza is one 2 m, grounded board, with independent quarters and baked colours', () => {
  const flavors = ['Marguerita', 'Mucarela', 'Calabresa', 'Banana'];
  const empty = Array(4).fill(null), rawDough = giantPizza(empty, false);
  for (const q of [empty, flavors, [flavors[0], null, null, flavors[3]], ...flavors.map((f) => Array(4).fill(f))]) for (const baked of [false, true]) {
    const g = giantPizza(q, baked);
    assert.ok(triangles(g) > 0 && triangles(g) <= 900);
    assert.equal(g.groups.length, 0);
    assert.ok(points(g).every(([x, y, z]) => Math.hypot(x, z) <= 1 + EPS && y >= -EPS && y <= 0.28));
    g.computeBoundingBox();
    assert.ok(Math.abs(g.boundingBox.min.y) < EPS && Math.abs(g.boundingBox.max.x - 1) < EPS && Math.abs(g.boundingBox.max.z - 1) < EPS);
  }
  assert.notDeepEqual(giantPizza(flavors, false).attributes.color.array, giantPizza(flavors, true).attributes.color.array);
  const added = new Set();
  for (const [i, f] of flavors.entries()) {
    const q = empty.map((k, j) => i === j ? f : k), g = giantPizza(q, false);
    assert.ok(triangles(g) > triangles(rawDough));
    added.add(triangles(g) - triangles(rawDough));
    // Toppings stay on their own filled quarter, using +z clockwise towards +x.
    for (const [x, y, z] of points(g).filter(([x, y, z]) => y >= 0.15 && Math.hypot(x, z) < 0.76)) {
      const a = (Math.atan2(x, z) + Math.PI * 2) % (Math.PI * 2);
      const local = (a - i * Math.PI / 2 + EPS + Math.PI * 2) % (Math.PI * 2);
      assert.ok(local <= Math.PI / 2 + 2 * EPS, `${f} out of its quarter at ${[x, y, z]}`);
    }
  }
  assert.equal(added.size, 4, 'distinct topping geometry for each flavor');
});

test('one noncasting batch strings small bulbs across the farm and keeps every post outside', (t) => {
  const g = lanternStrings(), count = triangles(g);
  assert.ok(count > 0 && count <= 1500); assert.equal(g.groups.length, 0); assert.equal(g.userData.casting, 0);
  assert.ok(points(g).every(([x, y, z]) => Math.abs(x) < 10 && z > -20 && z < 13.1 && y >= -EPS && y < 4.7));
  assert.ok(points(g).filter(([x, y, z]) => y < 3.3).every(([x, y, z]) => Math.abs(Math.abs(x) - 9.9) < 0.07 || z < -19.6));
  const chain = (bulbs, index) => {
    assert.ok(bulbs.length >= 17);
    const p = bulbs.map((v) => v[index]).sort((a, b) => a - b);
    assert.ok(p.slice(1).every((v, i) => v - p[i] > 0.95 && v - p[i] < 1.25), 'evenly spaced bulbs');
  };
  for (const cross of [-15, -8, 0.6, 8.5]) chain(LANTERN_BULBS.filter(([x, y, z]) => z === cross), 0);
  for (const x of [-9.9, 9.9]) chain(LANTERN_BULBS.filter(([u]) => u === x), 2);
  for (const [x, y, z] of LANTERN_BULBS) {
    assert.ok(Math.abs(x) <= 9.9 + EPS && z > -19.8 && z < 13 && y > 3.3 && y < 4.55);
    const visibleBulb = hit(g, [x, y, z + 0.08], [0, 0, -1]);
    assert.ok(visibleBulb && visibleBulb.distance < 0.085, 'a bulb is modelled at each glow anchor');
  }
  t.diagnostic(`${count} triangles, ${LANTERN_BULBS.length} bulbs`);
});

test('the oven has a broad flat muzzle over its recessed arch', () => {
  const g = geometry.forno;
  const sample = [-0.43, -0.27, 0, 0.27, 0.43].map((x) => hit(g, [x, 1.61, 3], [0, 0, -1])?.point.z);
  assert.ok(sample.every((z) => z > FORNO_MOUTH[2] + 0.08 && Math.abs(z - sample[2]) < 0.025));
  for (const x of [-0.17, 0, 0.17]) {
    const p = hit(g, [x, FORNO_MOUTH[1] + 0.07, 3], [0, 0, -1]);
    assert.ok(p && p.point.z < FORNO_MOUTH[2] - 0.07, 'nothing seals the opening');
  }
});

test('the capybara nose patch wraps over the muzzle and surrounds the nostrils', () => {
  const patch = forno(12, 13), nostrils = forno(13, 14), muzzle = forno(5, 6);
  for (const g of [patch, muzzle, nostrils]) g.computeBoundingBox();
  const p = patch.boundingBox, m = muzzle.boundingBox, n = nostrils.boundingBox;
  assert.ok(p.max.x / m.max.x > 0.37 && p.max.x / m.max.x < 0.47, 'a centered nose patch, not a separate snout');
  assert.ok(p.max.z >= m.max.z && p.min.z < m.max.z - 0.14, 'the patch wraps over the front edge');
  assert.ok(n.max.x < p.max.x - 0.05 && n.max.y >= p.max.y - 0.035, 'both nostrils are inside the upper nose patch');
  assert.ok(points(nostrils).every(([x]) => Math.abs(x) > 0.04), 'two close but separated nostrils');
  assert.ok(nostrils.attributes.color.getX(0) < patch.attributes.color.getX(0), 'nostrils are darker than the patch');
});
