// Search the autumn farm on a 10 cm grid. Run with a seed and, optionally, --all to move the taste too.
import { pathToFileURL } from 'node:url';
import { AUTUMN } from '../shared/autumn.js';
import { PAD_RADIUS, PLAYER_RADIUS } from '../shared/config.js';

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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), seed = Number(args.find(arg => !arg.startsWith('--')) ?? 1);
  if (args.includes('--check')) {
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
