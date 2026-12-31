import { COLORS, ITEMS, PACE, PLACES, SHADE, SOIL_RATE_PER_LEVEL, UNLOCKS, benchNeeds, feastNeeds, handsStuck, isOpen, padLimit, padVisible, partLimit, pizzaKitchen, placeOf, playerCapacity, playerSpeed } from '../shared/config.js';
import { distanceTo, resolve, walk } from '../shared/move.js';
import { addPlayer, buyUpgrade, createState, dropCarry, gotShells, movePlayer, step } from '../shared/sim.js';

const dt = 1 / 24;
// What the practice players go by in each place: from which unlock on they buy upgrades, share the work, buy more of them and buy all of them; who collects the coins.
const PLANS = {
  spring: { upgrades: 'tree2', share: 'juicer', machines: 'juicer', deeper: 'melons', cashier: 'otter' },
  summer: { upgrades: 'palm2', share: 'freezer', machines: 'palm2', deeper: 'caramelo', all: 'truck', cashier: 'arara' },
  // The farm has several dishes close together early on: buy only the walking and carrying essentials first.
  autumn: { upgrades: 'vine2', share: 'vine2', machines: 'gamba', deeper: 'tomate', all: 'gamba', cashier: 'gralha', essentials: 'gralha', upgradeShare: 0.07 },
};
const GUIDES = new Map();
function guideTo(place, plan) {
  const { stations: at, unlocks, upgrades } = place, stations = Object.entries(at);
  const supply = stations.filter(([, s]) => ['source', 'machine', 'vendor', 'net', 'truck'].includes(s.type)), machines = supply.filter(([, s]) => s.type === 'machine');
  // What a machine makes in the end: `after`: the machines its product still goes through, `dish`: what guests get.
  const recipes = Object.fromEntries(machines.map(([id, m]) => {
    const after = [];
    for (let next = m; (next = machines.find(([, o]) => o.from === next.to));) { after.push(next[0]); next = next[1]; }
    return [id, { after, dish: at[after.at(-1) ?? id].to }];
  }));
  return { plan, at, stations, unlocks, upgrades, pads: Object.keys(unlocks), supply, still: [...supply, ...stations.filter(([, s]) => ['bench', 'oven'].includes(s.type))].filter(([, s]) => s.solid), machines, recipes };
}
function guide(S) {
  const place = placeOf(S);
  if (!GUIDES.has(place)) GUIDES.set(place, guideTo(place, PLANS[S.place]));
  return GUIDES.get(place);
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const itemCount = (list, item) => list.filter(i => i === item).length;
const point = (x, z) => ({ x, z });

// Bot navigation is independent of the NPC planner. Try a straight joystick path,
// then route around visible corners of solids, and use the real player collisions.
function ray(S, a, b) {
  const n = Math.ceil(distance(a, b) / 0.24);
  for (let i = 1; i <= n; i++) {
    const x = a.x + (b.x - a.x) * i / n, z = a.z + (b.z - a.z) * i / n;
    if (distance(point(x, z), resolve(S, x, z)) > 1e-5) return false;
  }
  return true;
}

function navigator() {
  let key, graph;
  return (S, start, goals, action) => {
    const { stations, still, at } = guide(S);
    const layout = Object.keys(S.unlocked).sort().join(',');
    if (key !== layout) { key = layout; graph = null; }
    // Walking past changes nothing in the hands, but where we stop nothing else should be within reach.
    const allowed = action.type === 'pick' || action.type === 'gather' || action.type === 'put' ? action.id : '';
    const quiet = goals.filter(g => still.every(([id, s]) => id === allowed || !isOpen(S, id) || distanceTo(id, g.x, g.z, at) >= s.reach + 0.03));
    if (quiet.length) goals = quiet;
    const pass = (a, b) => ray(S, a, b);
    const straight = goals.filter(g => pass(start, g)).sort((a, b) => distance(start, a) - distance(start, b))[0];
    const optimistic = Math.min(...goals.map(g => distance(start, g)));
    if (straight && distance(start, straight) <= optimistic + 0.45) return [straight];
    if (!graph) {
      const nodes = stations.filter(([id, s]) => isOpen(S, id) && s.solid).flatMap(([, s]) => [-1, 1].flatMap(dx => [-1, 1].map(dz =>
        point(s.x + dx * (s.solid.w / 2 + 0.53), s.z + dz * (s.solid.d / 2 + 0.53))))).filter(p => distance(p, resolve(S, p.x, p.z)) < 1e-5);
      graph = { nodes, edges: nodes.map((a, i) => nodes.map((b, j) => i !== j && pass(a, b) ? distance(a, b) : Infinity)) };
    }
    const { nodes, edges } = graph;
    const seen = new Set(), parent = nodes.map(() => -1);
    const cost = nodes.map(p => pass(start, p) ? distance(start, p) : Infinity);
    let end = straight, best = straight ? distance(start, straight) : Infinity, last = -1;
    while (seen.size < nodes.length) {
      let i = -1, min = best;
      for (let j = 0; j < nodes.length; j++) if (!seen.has(j) && cost[j] < min) { i = j; min = cost[j]; }
      if (i < 0) break;
      seen.add(i);
      for (const g of goals) {
        const d = min + distance(nodes[i], g);
        if (d < best && pass(nodes[i], g)) { end = g; last = i; best = d; }
      }
      for (let j = 0; j < nodes.length; j++) if (min + edges[i][j] < cost[j]) { cost[j] = min + edges[i][j]; parent[j] = i; }
    }
    if (!end) return [];
    const path = [end];
    while (last !== -1) { path.unshift(nodes[last]); last = parent[last]; }
    return path;
  };
}

function goals(S, id) {
  const s = guide(S).at[id], m = S.movers?.[id], free = p => distance(p, resolve(S, p.x, p.z)) < 1e-5;
  if (s.type === 'vendor') return [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].map(([x, z]) => point(m.x + x, m.z + z)).filter(free);
  const x = s.solid.w / 2 + s.reach - 0.1, z = s.solid.d / 2 + s.reach - 0.1;
  const around = [point(s.x - x, s.z), point(s.x + x, s.z), point(s.x, s.z - z), point(s.x, s.z + z)];
  const there = around.filter(free);
  if (there.length || ['truck', 'net'].includes(s.type)) return there;
  // Something stands on all four sides a step away: right at the edge there is always room.
  const dx = s.solid.w / 2 + 0.5, dz = s.solid.d / 2 + 0.5;
  return [-1, -0.5, 0, 0.5, 1].flatMap(k => [point(s.x - dx, s.z + k * dz), point(s.x + dx, s.z + k * dz), point(s.x + k * dx, s.z - dz), point(s.x + k * dx, s.z + dz)]).filter(free);
}
const markOf = (S, id) => { const s = guide(S).at[id]; return point(s.x + S.shades[id].mark, s.z - s.solid.d / 2 - SHADE.back); };

function valid(S, bot, p) {
  const { at, unlocks } = guide(S);
  const a = bot.action;
  if (!a || S.time > bot.until) return false;
  const { type, id, item, target } = a;
  if (type === 'pad') return padVisible(S, id) && S.wallet > 0 && (padLimit(S, id) === unlocks[id].cost || (S.pads[id] || 0) < padLimit(S, id));
  if (type === 'pile') return S.piles[id] > 0;
  if (type === 'toss') return handsStuck(S, p);
  if (type === 'shade') {
    const { x, mark } = S.shades[id];
    return Math.abs(x - mark) > 0.06 && (bot.at < bot.path.length || distance(p, markOf(S, id)) <= SHADE.reach);
  }
  if (type === 'cart') return feastNeeds(S, id).some(([part]) => p.carry.includes(part));
  if (type === 'roll') return S.feasts[id].st === target;
  if (type === 'put') return p.carry.includes(item) && (
    S.benches?.[id] ? benchNeeds(S, id).includes(item)
      : S.ovens?.[id] ? S.ovens[id].in.length < at[id].maxIn : S.machines[id].in < at[id].maxIn);
  if (type === 'pick' && (S.benches?.[id] || S.ovens?.[id])) {
    return p.carry.length < playerCapacity(S) && itemCount(p.carry, item) < target
      && (S.benches?.[id]?.out === item || S.ovens?.[id]?.out[0] === item);
  }
  if (type === 'serve') return S.guests.some(g => g.st === 'wait' && g.pool === id && g.want && p.carry.includes(g.want.item));
  if (type === 'gather' && !feastNeeds(S, a.feastId).some(([part, n]) => part === item && itemCount(p.carry, part) < n)) return false;
  if (type === 'pick' && at[id].part && !Object.keys(S.benches).some(bench => benchNeeds(S, bench).includes(item))) return false;
  return p.carry.length < playerCapacity(S) && itemCount(p.carry, item) < target && (at[id].type === 'net' || S.sources[id]?.n || S.machines[id]?.out);
}

function choose(S, bot, bots, upgradesEnabled, padsEnabled, tends, saves, feast) {
  const { plan, at, unlocks, upgrades, pads, supply, machines, recipes } = guide(S);
  const p = S.players[bot.id], cap = playerCapacity(S);
  const others = bots.filter(b => b !== bot);
  const factoryBot = bots.length > 1 && S.unlocked[plan.share] && bot === bots[0];
  const runnerBot = bots.length > 1 && S.unlocked[plan.share] && !factoryBot;
  const shaded = id => S.shades?.[id]?.ok ? 1 + at[id].tip / 1.5 : 1;
  const claimed = (type, id) => others.some(b => b.action?.type === type && b.action.id === id && valid(S, b, S.players[b.id]));
  const poolDemand = {}, need = {}, gifts = {}, teammate = {}, waiting = {};
  for (const g of S.guests) if (g.st === 'wait' && g.want && !S.feasts?.[g.pool]) {
    const n = g.want.qty - g.want.got, item = g.want.item;
    poolDemand[g.pool] ??= {};
    poolDemand[g.pool][item] = (poolDemand[g.pool][item] || 0) + n;
    need[item] = (need[item] || 0) + n;
    gifts[item] = (gifts[item] || 0) + n * (shaded(g.pool) - 1);
    waiting[item] = (waiting[item] || 0) + 1;
  }
  // What one of it is worth now: more when guests in the shade want it.
  const worth = item => ITEMS[item].price * (1 + (gifts[item] || 0) / (need[item] || 1));
  const waiter = S.helpers.filter(h => h.role === 'waiter');
  for (const a of [...others.map(b => S.players[b.id]), ...waiter]) for (const i of a.carry) teammate[i] = (teammate[i] || 0) + 1;
  // Buy a useful level only when its price is a modest part of current income.
  if (upgradesEnabled && S.unlocked[plan.upgrades]) {
    const limit = Math.max(0, S.earned * (plan.upgradeShare ?? 0.18));
    const levels = [ ['basket', 2], ['shoes', 3], ['soil', 2], ['machines', 3], ['service', 3], ['helpers', 2] ];
    for (const [id, max] of levels) {
      if (plan.essentials && !S.unlocked[plan.essentials] && (!['shoes', 'basket'].includes(id) || S.upgrades[id])) continue;
      if (id === 'helpers' && S.helpers.length < 2 || id === 'machines' && !S.unlocked[plan.machines]) continue;
      const lv = S.upgrades[id] || 0, price = upgrades[id].costs[lv];
      if (lv < (S.unlocked[plan.all] ? 9 : max) && price < (lv < max ? limit : limit / 2) && price <= S.wallet && (S.unlocked[plan.deeper] || lv < 2)) {
        if (buyUpgrade(S, id)) break;
      }
    }
  }
  // The savings box waits for the end, or takes all it can as soon as it can.
  const affordable = !padsEnabled ? [] : pads.filter(id => padVisible(S, id) && !claimed('pad', id) &&
    S.wallet >= padLimit(S, id) - (S.pads[id] || 0) && (padLimit(S, id) === unlocks[id].cost || saves && (S.pads[id] || 0) < padLimit(S, id)));
  if (affordable.length) {
    const left = id => padLimit(S, id) - (S.pads[id] || 0), id = affordable.reduce((a, b) => left(a) < left(b) ? a : b);
    return { type: 'pad', id, goals: [unlocks[id].pad] };
  }
  let best = -Infinity, action;
  function offer(type, id, value, g, item, target, wait = 0, feastId) {
    if (type !== 'cart' && type !== 'roll' && (claimed(type, id) || type === 'gather' && claimed('pick', id) || type === 'pick' && S.feasts && claimed('gather', id))) return;
    const cost = 0.9 + wait + Math.min(...g.map(pos => distance(p, pos))) / playerSpeed(S);
    const score = value / cost;
    if (score > best) { best = score; action = { type, id, goals: g, item, target, feastId }; }
  }
  for (const [id, n] of Object.entries(S.piles)) if (n && (!S.unlocked[plan.cashier] || n >= 24)) {
    offer('pile', id, !S.unlocked[plan.cashier] ? n * 1.1 : n * 0.24, [at[id].pile]);
  }
  for (const [id, orders] of Object.entries(poolDemand)) {
    let value = 0;
    for (const [item, n] of Object.entries(orders)) value += Math.min(n, itemCount(p.carry, item)) * ITEMS[item].price;
    if (value) offer('serve', id, value * shaded(id) * (factoryBot ? 1.5 : runnerBot ? 2.6 : 2.1), goals(S, id));
  }
  for (const [id, m] of supply) if (S.machines[id]) {
    const n = Math.min(itemCount(p.carry, m.from), m.maxIn - S.machines[id].in);
    const rawValue = (need[m.from] || 0) > (teammate[m.from] || 0) ? 0.3 : 1;
    if (n) offer('put', id, (worth(recipes[id].dish) * (1 + n) / m.need) * rawValue * (factoryBot ? 1.7 : runnerBot ? 0.82 : 1.05), goals(S, id), m.from);
  }
  if (tends) for (const [id, shade] of Object.entries(S.shades ?? {})) if (Math.abs(shade.x - shade.mark) > SHADE.near * 0.8) {
    offer('shade', id, at[id].tip * S.guests.reduce((n, g) => n + (g.st === 'wait' && g.pool === id && g.want ? ITEMS[g.want.item].price * g.want.qty : 0), 0), [markOf(S, id)]);
  }
  if (feast) for (const id in S.feasts) {
    const f = S.feasts[id], { cart } = at[id], center = point(f.x, cart.z);
    if (f.st === 'toOven' || f.st === 'toTable') {
      offer('roll', id, 140, [center], undefined, f.st);
      continue;
    }
    const needs = feastNeeds(S, id);
    if (!needs.length) continue;
    let have = 0, left = 0;
    for (const [part, n] of needs) {
      have += Math.min(n, itemCount(p.carry, part));
      left += n;
    }
    const value = 110 + needs.length * 19;
    let gathering = false;
    for (const [src, source] of supply) {
      const item = source.item, missing = source.part && needs.find(([part]) => part === item)?.[1];
      if (!missing || !S.sources[src]?.n) continue;
      const own = itemCount(p.carry, item);
      const canPick = Math.min(missing - own - (teammate[item] || 0), partLimit(S) - own, cap - p.carry.length, S.sources[src].n);
      if (canPick <= 0 || claimed('gather', src)) continue;
      gathering = true;
      offer('gather', src, value * (0.8 + 0.35 * canPick), goals(S, src), item, own + canPick, 0, id);
    }
    if (have) {
      // Make a round of the garden before returning, unless the rest is already in other hands.
      const worth = value * (have === left || !gathering || p.carry.length >= cap ? 2 : 0.48 + 0.24 * have);
      offer('cart', id, worth, [center, point(f.x + 0.9, cart.z), point(f.x - 0.9, cart.z)]);
    }
  }
  if (S.benches) {
    const { raw, dishes } = pizzaKitchen(S);
    const work = Object.entries(S.benches).map(([id, bench]) => ({ id, bench, parts: benchNeeds(S, id) }));
    for (const { id, bench, parts } of work) {
      const delivering = parts.filter(part => p.carry.includes(part));
      const value = bench.for ? worth(bench.for) : worth(dishes[0]) / 2;
      if (delivering.length) offer('put', id, value * (delivering.length === parts.length ? 1.7 : 0.45), goals(S, id), delivering[0]);
      if (p.carry.length >= cap) continue;
      if (bench.out) offer('pick', id, worth(raw[bench.out]) * 1.4, goals(S, id), bench.out, itemCount(p.carry, bench.out) + 1);
      for (const [src, source] of supply) if (source.part && parts.includes(source.item) && !p.carry.includes(source.item)
        && (teammate[source.item] || 0) < work.filter(w => w.parts.includes(source.item)).length && S.sources[src]?.n) {
        const canFinish = delivering.length + 1 === parts.length;
        // One of each part leaves room even for calabresa with the smallest basket.
        offer('pick', src, value * (canFinish ? 0.84 : 0.62), goals(S, src), source.item, 1);
      }
    }
    for (const [id, oven] of Object.entries(S.ovens)) {
      const pizza = p.carry.find(item => Object.hasOwn(raw, item)), baked = oven.out[0];
      if (pizza && oven.in.length < at[id].maxIn) offer('put', id, worth(raw[pizza]) * 1.9, goals(S, id), pizza);
      if (baked && p.carry.length < cap && need[baked] > (teammate[baked] || 0) + itemCount(p.carry, baked)) {
        offer('pick', id, worth(baked) * 1.7, goals(S, id), baked, itemCount(p.carry, baked) + 1);
      }
    }
  }
  if (p.carry.length < cap) {
    for (const [id, s] of supply) {
      if (s.part) continue;
      const n = S.sources[id]?.n || S.machines[id]?.out || 0;
      if (!n && (s.type !== 'net' || !S.sources[id]) || s.type === 'truck' && !S.movers[id].here) continue;
      const item = s.item || s.to;
      const own = itemCount(p.carry, item), abroad = teammate[item] || 0;
      let target = Math.max(0, (need[item] || 0) - abroad - own);
      let price = worth(item) * (factoryBot ? 0.52 : runnerBot ? 0.7 : 0.62);
      for (const [machine, m] of machines) {
        const b = S.machines[machine], { after, dish } = recipes[machine];
        if (!b || m.from !== item || b.out >= m.maxOut) continue;
        let short = need[dish] || 0;
        for (const [id, o] of machines) if (id === machine || after.includes(id)) short -= (teammate[o.to] || 0) + itemCount(p.carry, o.to) + S.machines[id].out + S.machines[id].in / o.need;
        // A truck is emptied, so that it comes again; from the net one brings some in advance.
        const ahead = s.type === 'truck' ? s.load : s.type === 'net' ? 3 : factoryBot ? 1.25 : 0;
        const stock = Math.min(m.maxIn - b.in, Math.max(0, Math.ceil((short + ahead) * m.need)));
        if (stock > 0) {
          target += Math.max(0, stock - own - abroad);
          price = Math.max(price, (worth(dish) / m.need) * (factoryBot ? 0.97 : runnerBot ? 0.36 : waiter.length ? 0.75 : 0.52));
        }
      }
      const canPick = Math.min(s.type === 'net' ? cap : n, target, cap - p.carry.length);
      const wait = canPick <= n ? 0 : (canPick - n) * s.every / s.boost / PACE / (1 + SOIL_RATE_PER_LEVEL * (S.upgrades.soil || 0));
      if (canPick > 0) offer('pick', id, price * (canPick + 0.6), goals(S, id), item, own + canPick, wait);
    }
  }
  // A vendor may stop beside the guests, and cooks sometimes bring an unneeded part: use compost when nothing else takes it.
  if (!action && (S.movers || S.benches) && handsStuck(S, p)) action = { type: 'toss', id: 'compost', goals: goals(S, 'compost') };
  return action;
}

function rngOf(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ seed >>> 15, seed | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const stamp = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// A practice room has the requested place open.
const roomAt = (place, saved, layout) => place === 'spring' ? saved
  : { unlocked: Object.fromEntries(Object.keys(UNLOCKS).map(id => [id, true])), place, places: { [place]: saved }, layouts: layout && { [place]: layout }, ...(place === 'autumn' && { open: [place] }) };

const at = (S, id) => guide(S).at[id];

// feast: false leaves the giant pizza alone; layout: how the place stands, one of LAYOUTS; saved: the progress to start with; padsToo: false: nothing is unlocked on the way; shade: 'push' as people do, 'never' (nor do helpers), or 'always' there by itself; saves: fill the savings box whenever it takes something
export function play({ place = 'spring', layout, saved, count = 1, seed = 1, upgrades = true, padsToo = true, shade = 'push', saves = false, feast = true, limit = 7200, debug = false } = {}) {
  const S = createState(roomAt(place, saved, layout)), rng = rngOf(seed), nav = navigator(), purchases = [], shells = [], income = {}, dishes = {}, tips = {};
  let tosses = 0;
  const bells = {}, feastTimes = [];
  const bots = Array.from({ length: count }, (_, i) => ({ id: `bot${i + 1}`, ready: i * 0.12, at: 0, path: [] }));
  for (const [i, bot] of bots.entries()) addPlayer(S, { id: bot.id, name: `Bot ${i + 1}`, color: COLORS[i] });
  if (shade !== 'push') S.helpers = S.helpers.filter(h => h.role !== 'shader');
  let debugAt = 0;
  for (let i = 0; i < limit * 24 && !(padsToo && S.done); i++) {
    for (const b of bots) {
      const p = S.players[b.id];
      if (!valid(S, b, p)) {
        if (b.action) { b.action = null; b.ready = S.time + 0.075; }
        if (S.time + 1e-6 < b.ready) continue;
        b.action = choose(S, b, bots, upgrades, padsToo, shade === 'push', saves, feast);
        if (!b.action) { b.ready = S.time + 0.25; continue; }
        b.path = nav(S, p, b.action.goals, b.action); b.at = 0; b.layout = Object.keys(S.unlocked).length;
        b.until = S.time + (at(S, b.action.id)?.type === 'net' ? 30 : 15);
      } else if (b.layout !== Object.keys(S.unlocked).length) {
        b.path = nav(S, p, b.action.goals, b.action); b.at = 0; b.layout = Object.keys(S.unlocked).length;
      }
      if (b.action.type === 'roll') {
        const { id, target } = b.action, f = S.feasts[id], { cart } = at(S, id);
        const aim = point(f.x, cart.z);
        if (distance(p, aim) < cart.walk - 0.15 && ray(S, p, aim)) {
          b.path = [point(f.x + (target === 'toOven' ? -0.35 : 0.35), cart.z)]; b.at = 0;
        } else if (!(S.time < b.look)) {
          b.path = nav(S, p, [aim], b.action); b.at = 0; b.look = S.time + 0.5;
        }
      }
      // A vendor walks on until somebody comes close.
      const m = b.action.type === 'pick' && at(S, b.action.id).type === 'vendor' && S.movers[b.action.id];
      if (m && !(S.time < b.look)) { b.path = nav(S, p, distance(p, m) < 1.2 ? [p] : goals(S, b.action.id), b.action); b.at = 0; b.look = S.time + 0.25; }
      while (b.at < b.path.length && distance(p, b.path[b.at]) < 0.025) b.at++;
      if (b.at < b.path.length) {
        const aim = b.path[b.at], dx = aim.x - p.x, dz = aim.z - p.z, speed = playerSpeed(S);
        const move = Math.max(distance(p, aim), speed * dt);
        const next = walk(S, p, point(dx / move, dz / move), speed, dt);
        movePlayer(S, p.id, { ...next, ry: Math.atan2(dx, dz), moving: true });
      } else {
        movePlayer(S, p.id, { x: p.x, z: p.z, ry: p.ry, moving: false });
        if (b.action.type === 'toss') { dropCarry(S, p.id); tosses++; }
      }
    }
    if (shade === 'always') for (const s of Object.values(S.shades)) s.x = s.mark;
    for (const e of step(S, dt, rng)) {
      if (e.e === 'unlock' || e.e === 'upgrade') purchases.push({ time: S.time, ...e });
      if (e.e === 'pay') income[e.pool] = (income[e.pool] || 0) + e.amount, tips[e.pool] = (tips[e.pool] || 0) + e.tip;
      if (e.e === 'bell') bells[e.id] = S.time;
      if (e.e === 'feast') feastTimes.push(S.time - bells[e.id]);
      if (e.e === 'serve' || e.e === 'feast') {
        const item = e.item ?? 'pizzaGigante';
        dishes[item] = (dishes[item] || 0) + 1;
      }
    }
    const paid = Object.values(S.players).filter(p => p.pay.length);
    if (paid.length) shells.push({ time: S.time, amount: paid[0].pay[0].amount, pids: paid.map(p => p.id) });
    for (const p of paid) gotShells(S, p.id, p.pay.map(({ n }) => n));
    if (debug && S.time >= debugAt) {
      debugAt += 30;
      console.error(stamp(S.time), 'wallet/earned', S.wallet, S.earned, bots.map(b => `${b.action?.type}/${b.action?.id} ${S.players[b.id].carry}`),
        'orders', S.guests.filter(g => g.want).map(g => `${g.want.item}:${g.want.qty - g.want.got}`).join(' '), 'machines', S.machines);
    }
  }
  let prev = 0, gap = 0;
  for (const p of purchases) { gap = Math.max(gap, p.time - prev); prev = p.time; }
  return { S, time: S.time, purchases, shells, income, tips, dishes, tosses, ...(S.feasts && { feastTimes }), gap: Math.max(gap, S.time - prev) };
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const args = process.argv.slice(2), at = args.indexOf('--place'), place = at < 0 ? 'spring' : args.splice(at, 2)[1];
  const on = args.indexOf('--layout'), layout = on < 0 ? undefined : args.splice(on, 2)[1];
  const count = Number(args[0] || 1), seed = Number(args[1] || 1);
  if (![1, 2].includes(count) || !Number.isSafeInteger(seed) || !Object.hasOwn(PLANS, place ?? '')) {
    console.error(`Usage: .runtime/node scripts/balance.mjs [1|2] [seed] [--place ${Object.keys(PLANS).join('|')}] [--layout 3.7] [--no-upgrades] [--saves] [--debug]`);
    process.exitCode = 2;
  } else {
    const result = play({ place, layout, count, seed, upgrades: !args.includes('--no-upgrades'), saves: args.includes('--saves'), debug: args.includes('--debug') });
    const { unlocks, upgrades } = PLACES[place], finished = result.S.done;
    for (const p of result.purchases) {
      const what = p.e === 'unlock' ? unlocks[p.id].name : `${upgrades[p.id].name} ${p.level}`;
      console.log(`${stamp(p.time)}  ${p.e.padEnd(7)}  ${what} (${p.id})`);
    }
    console.log(`Longest purchase gap: ${stamp(result.gap)} (${result.gap.toFixed(1)} s)`);
    console.log(`${finished ? 'Finished' : 'Not finished'}: ${stamp(result.time)} (${result.time.toFixed(1)} s), ${count} bot(s), seed ${seed}`);
    if (!finished) process.exitCode = 1;
  }
}
