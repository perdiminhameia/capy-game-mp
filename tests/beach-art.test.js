import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { SUMMER, SUMMER_ITEMS, SUMMER_STATIONS } from '../shared/summer.js';
import { CLOTHES } from '../shared/wardrobe.js';

// Use the same vendored modules as the browser import map (no browser/GPU needed to build the geometry).
const hooks = registerHooks({ resolve(id, ctx, next) {
  const file = id === 'three' ? 'three.min.js' : id.startsWith('three/addons/') ? id.slice(6) : null;
  return next(file ? new URL(`../client/vendor/${file}`, import.meta.url).href : id, ctx);
} });
const [{ BEACH_CREATURES, BEACH_TOP }, { BEACH_GOODS }, { guest, helper, GUEST_TOP, HELPER_TOP }, { itemGeometry, ITEM_MODELS }, { BONE: B, clearKit },
  { BEACH_PAINT }, { clothesGeometry, HAT_TOP }, { CASTLE_MODELS, THING_MODELS }] = await Promise.all([
  import('../client/world/beach-creatures.js'), import('../client/world/beach-goods.js'), import('../client/world/animals.js'),
  import('../client/world/items.js'), import('../client/world/kit.js'), import('../client/world/beach-paint.js'), import('../client/world/clothes.js'), import('../client/world/beach-things.js'),
]).finally(() => hooks.deregister());

const triangles = (g) => g.index.count / 3;
const referenceGuest = guest('fox'), referenceItem = itemGeometry('juice');
const budgets = {
  guest: Math.max(...Object.keys(GUEST_TOP).map((id) => triangles(guest(id)))),
  helper: Math.max(...Object.keys(HELPER_TOP).map((id) => triangles(helper(id)))),
  good: Math.max(...ITEM_MODELS.map((id) => triangles(itemGeometry(id)))),
};
const guests = [...SUMMER.guests, SUMMER_STATIONS.vendor.model], helpers = Object.values(SUMMER.helpers);
const actors = [...guests, ...helpers], goods = Object.keys(SUMMER_ITEMS);
const geometry = Object.fromEntries(Object.entries({ ...BEACH_CREATURES, ...BEACH_GOODS }).map(([id, make]) => [id, make()]));
clearKit();

function builtLike(g, spring, budget) {
  assert.deepEqual(Object.keys(g.attributes).sort(), Object.keys(spring.attributes).sort());
  const num = g.attributes.position.count;
  for (const [name, a] of Object.entries(g.attributes)) {
    assert.equal(a.count, num, name);
    assert.equal(a.itemSize, spring.attributes[name].itemSize, name);
    assert.equal(a.normalized, spring.attributes[name].normalized, name);
    assert.equal(a.array.constructor, spring.attributes[name].array.constructor, name);
    assert.ok(a.array.every(Number.isFinite), name);
  }
  assert.ok(Number.isInteger(triangles(g)) && triangles(g) > 0 && triangles(g) <= budget, `${triangles(g)} / ${budget} triangles`);
  assert.ok(g.index.array.every((i) => i < num), 'valid indexed mesh');
  g.computeBoundingBox();
  return g.boundingBox;
}

test('the beach art covers the place catalogue, with a distinct model for every kind', () => {
  assert.deepEqual(Object.keys(BEACH_CREATURES).sort(), actors.toSorted());
  assert.deepEqual(Object.keys(BEACH_TOP).sort(), actors.toSorted());
  assert.deepEqual(Object.keys(BEACH_GOODS).sort(), goods.toSorted());
  for (const kind of [actors, goods]) for (const [i, id] of kind.entries()) for (const other of kind.slice(i + 1)) {
    assert.notDeepEqual(geometry[id].attributes.position.array, geometry[other].attributes.position.array, `${id} and ${other} share a mesh`);
  }
});

// Highest vertex under a standard towel, when a guest's head is tilted back as in World.drawGuest.
function towelContact(g) {
  const p = g.attributes.position, rig = g.attributes.aRig;
  const a = -0.36, c = Math.cos(a), s = Math.sin(a);
  let top = -Infinity;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), bone = rig.getX(i);
    let y = p.getY(i), z = p.getZ(i);
    if ([B.head, B.eye, B.joy].includes(bone)) [y, z] = [0.85 + (y - 0.85) * c - z * s, (y - 0.85) * s + z * c];
    if (Math.abs(x) < 0.191 && Math.abs(z + 0.29) < 0.118) top = Math.max(top, y - Math.sin(0.3) * (z + 0.29));
  }
  return top;
}

for (const id of actors) test(`${id} has a grounded, budgeted mesh with the walking rig and a fitting top`, (t) => {
  const g = geometry[id], budget = guests.includes(id) ? budgets.guest : budgets.helper;
  const { min, max } = builtLike(g, referenceGuest, budget), width = max.x - min.x, depth = max.z - min.z;
  assert.ok(Math.abs(min.y) < 0.015 && max.y >= 1.0 && max.y < 1.75, `height ${min.y} to ${max.y}`);
  assert.ok(width >= 0.65 && width <= 1.30 && depth >= 0.56 && depth <= 1.60, `footprint ${width} × ${depth}`);
  const rig = g.attributes.aRig, bones = new Set();
  for (let i = 0; i < rig.count; i++) bones.add(rig.getX(i));
  for (const bone of [B.none, B.head, B.legL, B.legR, B.tail, B.ear, B.eye, B.joy,
    id === 'macaw' ? B.wingL ?? B.armL : B.armL, id === 'macaw' ? B.wingR ?? B.armR : B.armR]) {
    assert.ok(bones.has(bone), `missing bone ${bone}`);
  }
  const top = BEACH_TOP[id];
  assert.ok(top <= max.y + 0.05 && top >= 0.90 && max.y - top < 0.34, `top ${top}, model reaches ${max.y}`);
  if (SUMMER.guests.includes(id)) {
    const gap = top - 0.02 - towelContact(g);
    assert.ok(Math.abs(gap) < 0.09, `towel too far from the supporting surface: ${gap} m`);
  }
  t.diagnostic(`${triangles(g)} / ${budget} triangles; top ${top} m`);
});

for (const id of goods) test(`${id} fits a stack, rests at ground level and stays within the goods budget`, (t) => {
  const g = geometry[id], { min, max } = builtLike(g, referenceItem, budgets.good);
  const diameter = Math.max(max.x - min.x, max.z - min.z);
  assert.ok(Math.abs(min.y) < 0.01 && max.y > 0.07 && max.y < 0.55, `height ${min.y} to ${max.y}`);
  assert.ok(diameter >= 0.36 && diameter < 0.50, `footprint ${diameter} m`);
  t.diagnostic(`${triangles(g)} / ${budgets.good} triangles`);
});

// Mean vertex colour of what faces up: what tells a stack apart from above.
function seen(g) {
  const n = g.attributes.normal, c = g.attributes.color, sum = [0, 0, 0];
  let weight = 0;
  for (let i = 0; i < n.count; i++) {
    const w = Math.max(0, n.getY(i)); weight += w;
    sum[0] += c.getX(i) * w; sum[1] += c.getY(i) * w; sum[2] += c.getZ(i) * w;
  }
  return sum.map((v) => v / weight);
}

test('raw, half-made and finished goods differ in colour from above', () => {
  for (const [a, b] of [['tigela', 'acai'], ['queijo', 'espetinho'], ['espetinho', 'queijoCoalho'], ['camaraoCru', 'empanado'], ['empanado', 'camarao'], ['camaraoCru', 'camarao']]) {
    // the two cheeses before the grill are told apart by their shape: a block on a board and a bar on a stick
    const d = Math.hypot(...seen(geometry[a]).map((v, i) => v - seen(geometry[b])[i]));
    assert.ok(d > 0.08, `${a} and ${b}: ${d.toFixed(3)}`);
  }
});

test('the bent shrimp bodies face outwards', () => {
  for (const id of ['camaraoCru', 'empanado']) {
    const p = geometry[id].attributes.position, ix = geometry[id].index.array;
    let volume = 0;
    const at = (i) => [p.getX(i), p.getY(i), p.getZ(i)];
    for (let i = 0; i < ix.length; i += 3) {
      const a = at(ix[i]), b = at(ix[i + 1]), c = at(ix[i + 2]);
      volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
    assert.ok(volume > 0.002, `${id}: ${volume}`);
  }
});

// What a painter draws, as a list of calls: enough to know that it draws, inside the field, and unlike any other.
function drawing(paint) {
  const log = [], note = (name) => (...args) => {
    assert.ok(args.flat(3).every((v) => typeof v !== 'number' || Number.isFinite(v)), name);
    log.push([name, ...args.filter((v) => typeof v !== 'object' || Array.isArray(v))]);
    return { addColorStop() {} };
  };
  const g = new Proxy({}, { get: (_, k) => note(k), set: (_, k, v) => { if (typeof v === 'string') log.push([k, v]); return true; } });
  const tools = Object.fromEntries(['pen', 'oval', 'poly', 'box', 'shine', 'heart', 'face'].map((k) => [k, (_, ...args) => note(k)(...args)]));
  paint(g, { ...tools, INK: '#4b3027' });
  return log;
}

test('every dish, station with a pad and helper of the beach has a picture of its own', () => {
  const pads = Object.keys(SUMMER.unlocks).map((id) => SUMMER_STATIONS[id]?.model).filter(Boolean);
  // the açaí pad's unlock has another name than its station
  const wanted = [...goods, ...helpers, ...pads, 'acaiBar', 'vendor', 'palm', 'tide'];
  for (const id of ['chairs', 'truck', 'net', 'castle', 'jaguar']) assert.ok(wanted.includes(id), id);
  const drawn = new Map();
  for (const id of new Set(wanted)) {
    if (['freezer', 'opener'].includes(id)) continue;   // their pads show a dish
    assert.ok(Object.hasOwn(BEACH_PAINT, id), `no picture of ${id}`);
    const log = drawing(BEACH_PAINT[id]), key = JSON.stringify(log);
    assert.ok(log.length >= 2, `${id} is a plain disc`);
    assert.ok(!drawn.has(key), `${id} looks like ${drawn.get(key)}`);
    drawn.set(key, id);
  }
});

test('the sandcastle hat is its own, no heavier or higher than the others, and carries a tray above itself', () => {
  const others = Object.keys(HAT_TOP).filter((id) => id !== 'sandcastle' && CLOTHES[id]?.slot === 'hat').map((id) => [id, clothesGeometry(id)]);
  const g = clothesGeometry('sandcastle'), { min, max } = builtLike(g, others[0][1], Math.max(...others.map(([, o]) => triangles(o))));
  for (const [id, o] of others) assert.notDeepEqual(g.attributes.position.array, o.attributes.position.array, id);
  const rig = g.attributes.aRig;
  for (let i = 0; i < rig.count; i++) assert.equal(rig.getX(i), B.head, 'moves with the head');
  assert.ok(min.y > 1.2 && max.y - min.y > 0.3, `sits on the head: ${min.y} to ${max.y}`);
  const pineapple = clothesGeometry('pineapple'); pineapple.computeBoundingBox();
  assert.ok(max.y < pineapple.boundingBox.max.y, 'lower than the pineapple');
  assert.ok(HAT_TOP.sandcastle >= max.y - 0.02 && HAT_TOP.sandcastle <= HAT_TOP.pineapple, `top ${HAT_TOP.sandcastle}, model reaches ${max.y}`);
  clearKit();
});

test('the wardrobe has a picture of the sandcastle', () => {
  const read = (id) => readFileSync(new URL(`../client/art/clothes/${id}.png`, import.meta.url));
  assert.ok(!read('sandcastle').equals(read('beach')), 'still the beach hat');
  assert.deepEqual([...read('sandcastle').subarray(1, 4)], [...Buffer.from('PNG')]);
});


test('castle stages fit the footprint and never exceed the finished model budget', (t) => {
  const full = THING_MODELS.castle[0](), budget = triangles(full), models = Object.fromEntries(Object.entries(CASTLE_MODELS).map(([id, make]) => [id, make()]));
  for (const [id, g] of Object.entries(models)) {
    const n = triangles(g); assert.ok(n <= budget, `${id}: ${n} / ${budget}`); g.computeBoundingBox();
    assert.ok(g.boundingBox.min.x >= -1.16 && g.boundingBox.max.x <= 1.16 && g.boundingBox.min.z >= -1.16 && g.boundingBox.max.z <= 1.16, id);
    assert.ok(g.attributes.position.array.every(Number.isFinite), id); t.diagnostic(`${id}: ${n} triangles`);
  }
  const heap = triangles(models.castleSite) + triangles(models.castleHeap); assert.ok(heap <= budget); t.diagnostic(`heap total ${heap}; finished ${budget} triangles`);
});
