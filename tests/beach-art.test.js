import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { SUMMER, SUMMER_ITEMS, SUMMER_STATIONS } from '../shared/summer.js';

// Use the same vendored modules as the browser import map (no browser/GPU needed to build the geometry).
const hooks = registerHooks({ resolve(id, ctx, next) {
  const file = id === 'three' ? 'three.min.js' : id.startsWith('three/addons/') ? id.slice(6) : null;
  return next(file ? new URL(`../client/vendor/${file}`, import.meta.url).href : id, ctx);
} });
const [{ BEACH_CREATURES, BEACH_TOP }, { BEACH_GOODS }, { guest, helper, GUEST_TOP, HELPER_TOP }, { itemGeometry, ITEM_MODELS }, { BONE: B, clearKit }] = await Promise.all([
  import('../client/world/beach-creatures.js'), import('../client/world/beach-goods.js'), import('../client/world/animals.js'),
  import('../client/world/items.js'), import('../client/world/kit.js'),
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
