// Search the autumn farm on a 10 cm grid. Run with a seed and, optionally, --all to move the taste too.
// New part lists: .runtime/node scripts/arrange.mjs --parts 20261231 [--front] (omit --front to search the back).
// Draft lists only: --replace 5,6 prints replacements for entries that failed a mixed time check.
// Verify solo times: .runtime/node scripts/arrange.mjs --times (seeds 1, 2, including 15 mixed rooms; --mixed runs only those).
import { pathToFileURL } from 'node:url';
import { AUTUMN } from '../shared/autumn.js';
import { LAYOUTS, PAD_RADIUS, PLAYER_RADIUS, placeOf } from '../shared/config.js';
import { play } from './balance.mjs';

const EPS = 1e-8, clear = PLAYER_RADIUS + 0.04;
const newStations = ['bananas', 'smokehouse', 'onions', 'dairy2', 'benchB', 'tubC', 'tableC'];
const fixed = ['oven', 'festa', 'forno', 'compost'];
const counter = s => ['source', 'machine', 'bench', 'oven'].includes(s.type);
const board = s => ['machine', 'bench', 'oven'].includes(s.type);
const tall = s => ['araucaria', 'bananaTree', 'smokehouse'].includes(s.model);
const area = ({ x, z, solid: { w, d } = { w: 0, d: 0 } }) => [x - w / 2, x + w / 2, z - d / 2, z + d / 2];
const gap = (a, b) => {
  const x = Math.max(a[0] - b[1], b[0] - a[1]), z = Math.max(a[2] - b[3], b[2] - a[3]);
  return x < 0 && z < 0 ? Math.max(x, z) : Math.hypot(Math.max(0, x), Math.max(0, z));
};
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const inside = ([x0,x1,z0,z1], { minX, maxX, minZ, maxZ }, margin = 0) => Math.min(x0 - minX, maxX - x1, z0 - minZ, maxZ - z1) >= margin - EPS;
const round = x => Math.round(x * 10) / 10;
function kitchen(place) {
  const { stations, unlocks, spawn } = place, { cart } = stations.festa;
  const lane = [cart.oven, cart.table, cart.z, cart.z];
  const solids = Object.entries(stations).filter(([, s]) => s.solid);
  const attached = Object.fromEntries(Object.keys(unlocks).map(id => [id, solids.find(([_, s]) => s.unlock === id && dist(s, unlocks[id].pad) < EPS)?.[0]]));
  const marks = [['spawn', spawn, clear], ...Object.entries(unlocks).filter(([id]) => !attached[id]).map(([id, u]) => [id, u.pad, 0.7])];
  return { lane, solids, attached, marks };
}

// The same geometry drives both the search and the diagnostics. A signed box gap also
// tells the search how far it has to move something already inside another solid.
function geometry(place, data, report, only) {
  const { world, spawn } = place, { lane, solids, marks } = data;
  let cost = 0;
  function needs(d, min, a, b) {
    if (d >= min - EPS) return;
    cost += 0.2 + (min - d) ** 2;
    if (report) report.push(`${a}: ${b} (${d.toFixed(2)} < ${min})`);
  }
  function hidden(a, b, id, other) {
    if (!board(b)) return;
    const [w, d] = a.model === 'longTable' ? [3.8, 3.4] : tall(a) ? [1.6, 4.2] : [0, 0];
    if (a.z > b.z && a.z - b.z < d && Math.abs(a.x - b.x) < w) needs(0, 1, other, `behind ${id}`);
  }
  function pileAt(s, id, t, other) {
    if (!s.pile) return;
    const avoid = s.type === 'feast' && (counter(t) || t.type === 'pool');
    needs(gap(area(s.pile), area(t)), avoid ? t.reach + 0.01 : clear, `${id} coins`, other);
  }
  for (let i = 0; i < solids.length; i++) {
    const [id, s] = solids[i], a = area(s);
    if (!only || id === only) {
      for (const edge of [a[0] - world.minX, world.maxX - a[1], a[2] - world.minZ, world.maxZ - a[3]]) {
        needs(edge, 0, id, 'outside the farm');
        if (edge > 0.31 && edge < 1) needs(Math.max(0.31 - edge, edge - 1), 0, id, 'beside a fence');
      }
      needs(gap(a, lane), 1.5, id, 'cart lane');
      for (const [name, p, room] of marks) needs(gap(a, area(p)), name === 'spawn' && counter(s) ? s.reach + 0.01 : room, id, name);
      if (s.pile) {
        pileAt(s, id, s, id);
        needs(1.3 - gap(a, area(s.pile)), 0.001, id, 'coins too far away');
        if (!inside(area(s.pile), world, clear)) needs(0, 1, id, 'coins by the fence');
        if (s.type === 'feast') needs(gap(area(s.pile), lane), 0.8, id, 'coins on the cart lane');
      }
    }
    for (let j = i + 1; j < solids.length; j++) {
      const [other, t] = solids[j];
      if (only && only !== id && only !== other) continue;
      const different = !s.item || s.item !== t.item;
      needs(gap(a, area(t)), counter(s) && counter(t) && different ? s.reach + t.reach : 1, id, other);
      hidden(s, t, id, other); hidden(t, s, other, id);
      pileAt(s, id, t, other); pileAt(t, other, s, id);
    }
  }
  if (!only) {
    for (const [name, p, room] of marks) if (!inside(area(p), world, room)) needs(0, 1, name, 'mark by the fence');
    const pads = Object.entries(place.unlocks), prior = id => place.unlocks[id].after.flatMap(p => [p, ...prior(p)]);
    for (const [i, [id, u]] of pads.entries()) {
      needs(dist(u.pad, spawn), PAD_RADIUS + 0.3, id, 'pad by the start');
      if (!data.attached[id] && solids.some(([, s]) => s.unlock === id)) needs(0, 1, id, 'pad off its station');
      for (const [other, v] of pads.slice(i + 1)) if (!prior(id).includes(other) && !prior(other).includes(id)) needs(dist(u.pad, v.pad), 2 * PAD_RADIUS + 0.2, id, `${other} pad`);
    }
  }
  return cost;
}

// Seats are inside a solid; check their approaches, where a guest actually walks.
function checkWalking(place, data, report) {
  const { world, spawn } = place, { solids, marks, attached } = data, boxes = solids.map(([, s]) => area(s));
  const step = 0.2, width = Math.ceil((world.maxX - world.minX) / step) + 1, height = Math.ceil((world.maxZ - world.minZ) / step) + 1;
  function grid(start, open) {
    const point = (i, j) => ({ x: world.minX + i * step, z: world.minZ + j * step });
    const free = p => inside(area(p), world, PLAYER_RADIUS) && open.every(b => gap(area(p), b) >= PLAYER_RADIUS - EPS);
    const seen = new Uint8Array(width * height), reached = [];
    const todo = [[Math.round((start.x - world.minX) / step), Math.round((start.z - world.minZ) / step)]];
    const directions = [[1,0], [-1,0], [0,1], [0,-1]];
    while (todo.length) {
      const [i,j] = todo.pop(), key = j * width + i;
      if (i < 0 || j < 0 || i >= width || j >= height || seen[key]) continue;
      seen[key] = 1;
      const p = point(i, j);
      if (!free(p)) continue;
      reached.push(p);
      for (const [di,dj] of directions) if (free(point(i + di / 2, j + dj / 2))) todo.push([i + di, j + dj]);
    }
    return reached;
  }
  const reached = grid(spawn, boxes), near = (p, points = reached) => points.some(q => dist(p, q) < 0.23);
  if (!near({ x: place.gate.x, z: world.maxZ - PLAYER_RADIUS - 0.2 })) report.push('gate: no way into the farm');
  for (const [id, s] of solids) {
    if (s.reach && !reached.some(p => gap(area(p), area(s)) <= s.reach)) report.push(`${id}: no walkable side`);
    if (s.pile && !near(s.pile)) report.push(`${id}: cannot walk to the coins`);
    if (s.seats) for (const [i, [dx, dz]] of s.seats.entries()) {
      const x = s.x + dx, z = s.z + dz, [l,r,b,f] = area(s), d = PLAYER_RADIUS + 0.1;
      if (![{ x, z: b - d }, { x, z: f + d }, { x: l - d, z }, { x: r + d, z }].some(p => near(p))) report.push(`${id}: no approach to seat ${i + 1}`);
    }
  }
  for (const [id, pad] of marks) if (!near(pad)) report.push(`${id}: cannot walk to the mark`);
  // Removing each locked solid cannot remove a path; the pad at its centre still needs an approach.
  for (const [id, station] of Object.entries(attached)) if (station) {
    const remaining = solids.filter(([, s]) => s.unlock !== id).map(([, s]) => area(s));
    if (!near(place.unlocks[id].pad, grid(place.spawn, remaining))) report.push(`${id}: cannot walk to the pad before building`);
  }
}

export function problems(place) {
  const issues = [], data = kitchen(place);
  geometry(place, data, issues);
  if (!issues.length) checkWalking(place, data, issues);
  return issues;
}

function score({ stations: s }) {
  const parts = [s.bananas, s.onions, s.smokehouse];
  const circuit = da => dist(s.dough, da) + dist(da, s.benchA) + dist(s.dough, s.benchA) + dist(s.benchA, s.oven);
  return Math.min(circuit(s.dairy), circuit(s.dairy2)) * 0.06
    + parts.reduce((n, p) => n + Math.max(0, Math.min(dist(p, s.benchA), dist(p, s.benchB)) - 8) ** 2 * 0.16, 0)
    + Math.max(0, 5 - dist(s.benchA, s.benchB)) ** 2 * 0.16
    + (dist(s.benchB, s.oven) + dist(s.benchB, s.dough) + Math.min(dist(s.benchB, s.dairy), dist(s.benchB, s.dairy2))) * 0.025
    + ['tub', 'table'].reduce((n, model) => { const seats = Object.values(s).filter(p => p.model === model); return n + (seats.some(p => p.z < -4) && seats.some(p => p.z > 1.5) ? 0 : 2); }, 0)
    + Object.values(s).reduce((n, p) => n + (p.solid ? Math.max(0, 1.5 - gap(area(p), [-1,1,8.8,13])) * 0.9 + Math.max(0, 0.6 - gap(area(p), [-7,7,10,10])) : 0), 0)
    + Math.max(0, s.smokehouse.z - 1.5) * 0.5;
}

function rngOf(seed) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

export function search(place, { seed = 1, move = newStations, steps = 80_000 } = {}) {
  const rand = rngOf(seed), candidate = structuredClone(place), data = kitchen(candidate);
  const moving = data.solids.filter(([id]) => move.includes(id) && !fixed.includes(id));
  const finalists = [];
  let best, bestScore = Infinity, wish = score(candidate);
  const keepBest = () => {
    if (wish < bestScore && !geometry(candidate, data)) { best = structuredClone(candidate); bestScore = wish; }
  };
  keepBest();
  if (best) finalists.push(best);
  for (let i = 0; i < steps && moving.length; i++) {
    const [id, s] = moving[Math.floor(rand() * moving.length)], { x, z, pile } = s;
    const old = geometry(candidate, data, null, id) * 10 + wish, t = 0.9 * (1 - i / steps) ** 2 + 0.015;
    const { minX, maxX, minZ, maxZ } = candidate.world, jump = rand() < 0.16;
    s.x = round(jump ? minX + rand() * (maxX - minX) : x + (rand() - 0.5) * (0.6 + 4 * t));
    s.z = round(jump ? minZ + rand() * (maxZ - minZ) : z + (rand() - 0.5) * (0.6 + 4 * t));
    if (pile) {
      const dir = rand();
      s.pile = rand() < 0.16 ? dir < 0.5
        ? { x: round(s.x + (dir < 0.25 ? -1 : 1) * (s.solid.w / 2 + 0.7)), z: s.z }
        : { x: s.x, z: round(s.z + (dir < 0.75 ? -1 : 1) * (s.solid.d / 2 + 0.7)) }
        : { x: round(pile.x + s.x - x), z: round(pile.z + s.z - z) };
    }
    const next = score(candidate), change = geometry(candidate, data, null, id) * 10 + next - old;
    if (change > 0 && rand() > Math.exp(-change / t)) { Object.assign(s, { x, z, ...(pile && { pile }) }); continue; }
    if (s.unlock && data.attached[s.unlock] === id) candidate.unlocks[s.unlock].pad = { x: s.x, z: s.z };
    wish = next;
    keepBest();
    // Walking checks are more expensive than the box checks, so keep a few finalists.
    if (i % 10_000 === 0 && best && finalists.at(-1) !== best) finalists.push(best);
  }
  if (best && finalists.at(-1) !== best) finalists.push(best);
  return finalists.findLast(f => !problems(f).length);
}

// Each part includes seats. The original press and smokehouse predate the division;
// their original positions still have to work opposite every nonzero part.
const parts = [
  ['vine1', 'vine2', 'press', 'araucaria1', 'araucaria2', 'pot', 'dough', 'dairy', 'tomatoes', 'benchA', 'tableB', 'tubC', 'tableC'],
  ['tubA', 'tubB', 'tableA', 'bananas', 'smokehouse', 'onions', 'dairy2', 'benchB'],
];
const gateWay = [-1, 1, 6.8, 13];
const pathLength = (s, ids) => ids.slice(1).reduce((n, id, i) => n + dist(s[ids[i]], s[id]), 0);
const pizza = ['dough', 'dairy', 'tomatoes', 'benchA', 'oven'];
const lateParts = ['bananas', 'smokehouse', 'onions', 'dairy2'];
const base = AUTUMN.stations;
const circuitLimit = pathLength(base, pizza) * 1.3;
const partLimits = lateParts.map(id => Math.min(dist(base[id], base.benchA), dist(base[id], base.benchB)) * 1.3);
const outer = (s, part) => part === 0
  ? -4 - Math.max(s.z + s.solid.d / 2, s.pile?.z ?? -Infinity)
  : Math.min(s.z - s.solid.d / 2, s.pile?.z ?? Infinity) - 1.5;
function padExit(id, s) {
  // After a purchase the collision solver pushes a player off the pad along the
  // closest side. Don't let the new fence-side gap catch them against the fence.
  if (base[id].unlock && dist(base[id], AUTUMN.unlocks[base[id].unlock].pad) < EPS) {
    const { minZ, maxZ } = AUTUMN.world, [, , z0, z1] = area(s);
    return Math.min(z0 - minZ, maxZ - z1) - 1;
  }
  return Infinity;
}
const sq = n => Math.max(n, 0) ** 2;
const different = (a, b, ids) => ids.filter(id => dist(a[id], b[id]) > 3).length >= 4;

function scorePart(s, part, previous, target) {
  const ids = parts[part], side = ids.reduce((n, id) => n + sq(0.09 - outer(s[id], part)) + sq(-padExit(id, s[id])), 0);
  const gate = ids.reduce((n, id) => n + sq(0.08 - gap(area(s[id]), gateWay)), 0);
  const circuit = pathLength(s, pizza);
  // Late ingredients must be close to their own bench in every front, regardless of the back.
  const ingredients = lateParts.reduce((n, id, i) => n + sq(dist(s[id], s.benchB) - partLimits[i]), 0);
  const variety = previous.reduce((n, other) => {
    const fourth = ids.map(id => dist(other[id], s[id])).sort((a, b) => b - a)[3];
    return n + sq(3.45 - fourth);
  }, 0);
  // Favour trips of similar length to the first farm without selecting only its nearest neighbours.
  const trips = [['vine1', 'press', 'tubA'], ['araucaria1', 'pot', 'tubB'], ['dough', 'dairy', 'benchA', 'oven', 'tableA']];
  const travel = trips.reduce((n, route) => n + sq(Math.abs(pathLength(s, route) - pathLength(base, route)) - 2), 0);
  const design = ids.reduce((n, id) => n + dist(s[id], target[id]), 0);
  return 10 * (side + gate + ingredients + sq(circuit - circuitLimit)) + 3 * variety + 0.10 * travel + 0.09 * design;
}

function validPart(s, part, previous) {
  return parts[part].every(id => outer(s[id], part) > EPS && padExit(id, s[id]) >= -EPS && gap(area(s[id]), gateWay) >= -EPS)
    && previous.every(other => different(s, other, parts[part]))
    && pathLength(s, pizza) <= circuitLimit + EPS
    && lateParts.every((id, i) => dist(s[id], s.benchB) <= partLimits[i] + EPS);
}

function proposedPart(part, previous, rand, steps) {
  const candidate = structuredClone(AUTUMN), s = candidate.stations, { world } = candidate, ids = parts[part];
  // A new design target each attempt, not just a small jitter of the existing picture.
  const target = Object.fromEntries(ids.map(id => [id, { x: (rand() - 0.5) * 17, z: part === 0 ? -5 - rand() * 13 : 3 + rand() * 8 }]));
  if (part === 1) candidate.unlocks.luzes.pad = { x: round((rand() - 0.5) * 1.4), z: round(11.1 + rand() * 0.9) };
  const data = kitchen(candidate);
  let wish = scorePart(s, part, previous, target), bestScore = Infinity, best;
  const minZ = part === 0 ? world.minZ : 1.5, maxZ = part === 0 ? -4 : world.maxZ;
  for (let i = 0; i < steps; i++) {
    const id = ids[Math.floor(rand() * ids.length)], first = s[id];
    const other = rand() < 0.11 ? ids[Math.floor(rand() * ids.length)] : id;
    const second = s[other], originals = [{ ...first }, ...(id === other ? [] : [{ ...second }])];
    const idsMoved = id === other ? [id] : [id, other];
    const temperature = 1.8 * (1 - i / steps) ** 2 + 0.025;
    const constraints = () => idsMoved.reduce((n, name) => n + geometry(candidate, data, null, name), 0) * 9;
    const old = constraints() + wish;
    const jump = rand() < 0.14;
    const place = (a, x, z) => {
      const dx = x - a.x, dz = z - a.z;
      a.x = x; a.z = z;
      if (a.pile) a.pile = { x: round(a.pile.x + dx), z: round(a.pile.z + dz) };
    };
    if (id !== other) {
      place(first, second.x, second.z);
      place(second, originals[0].x, originals[0].z);
    } else {
      place(first, round(jump ? world.minX + rand() * (world.maxX - world.minX) : first.x + (rand() - 0.5) * (0.6 + 3 * temperature)),
        round(jump ? minZ + rand() * (maxZ - minZ) : first.z + (rand() - 0.5) * (0.6 + 3 * temperature)));
      if (first.pile && rand() < 0.22) {
        const dir = Math.floor(rand() * 4), d = round(0.55 + rand() * 0.5);
        first.pile = dir < 2 ? { x: round(first.x + (dir ? 1 : -1) * (first.solid.w / 2 + d)), z: first.z }
          : { x: first.x, z: round(first.z + (dir === 2 ? 1 : -1) * (first.solid.d / 2 + d)) };
      }
    }
    const next = scorePart(s, part, previous, target), change = constraints() + next - old;
    if (change > 0 && rand() > Math.exp(-change / temperature)) {
      idsMoved.forEach((name, j) => Object.assign(s[name], originals[j]));
      continue;
    }
    for (const name of idsMoved) {
      const { x, z, unlock } = s[name];
      if (unlock && data.attached[unlock] === name) candidate.unlocks[unlock].pad = { x, z };
    }
    if (next < bestScore && validPart(s, part, previous) && !geometry(candidate, data)) {
      best = structuredClone(candidate); bestScore = next;
    }
    wish = next;
  }
  if (!best || problems(best).length) return;
  const entry = Object.fromEntries(ids.map(id => {
    const { x, z, pile } = best.stations[id];
    return [id, [x, z, ...(pile ? [pile.x, pile.z] : [])]];
  }));
  if (part === 1) { const { x, z } = best.unlocks.luzes.pad; entry.pads = { luzes: [x, z] }; }
  return { entry, stations: best.stations, score: bestScore };
}

const farmAt = layout => placeOf({ place: 'autumn', layouts: { autumn: layout } });
const timeSeeds = [1, 2];
const solo = (layout, seed, limit) => play({ place: 'autumn', layout, seed, limit });
const baseline = () => timeSeeds.map(seed => {
  const { S, time } = solo('0.0', seed);
  if (!S.done) throw Error('O jogador de teste não terminou a primeira fazenda.');
  return time;
});
function times(layout, first, band = 0.12) {
  const results = timeSeeds.map((seed, i) => solo(layout, seed, Math.ceil(first[i] * (1 + band))));
  const ok = results.every(({ S, time }, i) => S.done && Math.abs(time / first[i] - 1) <= band);
  console.error(`${layout}: ${results.map(({ S, time, purchases }) => `${time.toFixed(1)} s${S.done ? '' : `+ (${purchases.findLast(p => p.e === 'unlock')?.id ?? '—'})`}`).join(' / ')}${ok ? '' : ' (fora do limite)'}`);
  return ok;
}

function mixed(seed) {
  const [back, front] = LAYOUTS.autumn, rand = rngOf(seed), samples = [];
  const mixes = back.slice(1).flatMap((_, i) => front.slice(1).map((_, j) => [i + 1, j + 1]));
  for (let i = 0; i < 15 && mixes.length; i++) samples.push(mixes.splice(Math.floor(rand() * mixes.length), 1)[0]);
  return samples;
}

function findParts(seed, part, count, replace = []) {
  const rand = rngOf(seed), first = baseline(), list = LAYOUTS.autumn[part];
  const name = (i, j = 0) => part === 0 ? `${i}.${j}` : `${j}.${i}`;
  const selected = replace.length ? list.flatMap((_, i) => replace.includes(i) ? [] : [farmAt(name(i)).stations]) : [base];
  const samples = mixed(1);
  // Append temporary ids here so the practice player's normal placeOf path is used.
  const length = list.length;
  let found = 0;
  try {
    for (let i = 0; found < count && i < count * 18; i++) {
      const next = proposedPart(part, selected, rand, 18_000);
      if (!next) { console.error(`Tentativa ${i + 1}: sem espaço.`); continue; }
      const index = list.push(next.entry) - 1, layout = name(index), target = replace[found];
      console.error(`Tentativa ${i + 1}, nota ${next.score.toFixed(2)}`);
      // Leave some margin when replacing a draft that didn't mix well.
      if (!times(layout, first, target ? 0.07 : 0.12)) continue;
      if (target && !samples.filter(pair => pair[part] === target).every(pair => times(name(index, pair[1 - part]), first))) continue;
      selected.push(next.stations); found++;
      if (target) console.error(`Troca para o arranjo ${target}:`);
      console.log(`    ${literal(next.entry)},`);
    }
  } finally { list.length = length; }
  return found === count;
}

function literal(entry) {
  return `{ ${Object.entries(entry).map(([id, value]) => `${id}: ${Array.isArray(value) ? `[${value.join(', ')}]` : literal(value)}`).join(', ')} }`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), seed = Number(args.find(arg => !arg.startsWith('--')) ?? 1);
  if (args.includes('--parts')) {
    const at = args.indexOf('--count'), pick = args.indexOf('--replace'), replace = pick === -1 ? [] : args[pick + 1].split(',').map(Number);
    const count = replace.length || (at === -1 ? 10 : Number(args[at + 1]));
    if (!findParts(seed, args.includes('--front') ? 1 : 0, count, replace)) { console.error('Não achei arranjos suficientes. Tente outra semente.'); process.exitCode = 1; }
  } else if (args.includes('--times')) {
    const [back, front] = LAYOUTS.autumn, first = baseline(), samples = args.includes('--mixed') ? [] : [
      ...back.map((_, i) => `${i}.0`), ...front.slice(1).map((_, i) => `0.${i + 1}`),
    ];
    for (const pair of mixed(seed)) samples.push(pair.join('.'));
    for (const layout of samples) {
      const issues = problems(farmAt(layout));
      if (issues.length) { console.error(layout, issues.join('\n')); process.exitCode = 1; }
      if (!times(layout, first)) process.exitCode = 1;
    }
  } else if (args.includes('--check')) {
    const issues = problems(AUTUMN);
    if (issues.length) { console.error(issues.join('\n')); process.exitCode = 1; }
    else console.log('Tudo certo com a fazenda.');
  } else {
    const move = args.includes('--all') ? Object.keys(AUTUMN.stations) : newStations;
    const result = search(AUTUMN, { seed, move });
    if (!result) { console.error('Não achei um lugar para tudo. Tente outra semente.'); process.exitCode = 1; }
    else {
      for (const [id, { x, z, pile }] of Object.entries(result.stations)) if (move.includes(id)) console.log(`${id}: [${[x, z, ...(pile ? [pile.x, pile.z] : [])].join(', ')}],`);
      console.log(`Nota: ${score(result).toFixed(2)}`);
    }
  }
}
