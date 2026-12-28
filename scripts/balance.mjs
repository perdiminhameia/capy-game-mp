import { COLORS, ITEMS, STATIONS, UNLOCKS, UPGRADES, isOpen, padVisible, playerCapacity, playerSpeed } from '../shared/config.js';
import { distanceTo, resolve, walk } from '../shared/move.js';
import { addPlayer, buyUpgrade, createState, gotShells, movePlayer, step } from '../shared/sim.js';

const dt = 1 / 24;
const stations = Object.entries(STATIONS);
const supply = stations.filter(([, s]) => s.type === 'source' || s.type === 'machine');
const factory = Object.fromEntries(supply.filter(([, s]) => s.type === 'machine').map(([id, s]) => [s.to, id]));
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const itemCount = (list, item) => list.filter(i => i === item).length;
const point = (x, z) => ({ x, z });
const pads = Object.keys(UNLOCKS);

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
  let key, graphs;
  return (S, start, goals, action) => {
    const layout = Object.keys(S.unlocked).sort().join(',');
    if (key !== layout) { key = layout; graphs = new Map(); }
    // Don't let an incidental juice pickup or deposit fill our last free slot
    // or steal an orange on the way to a guest. Leave any range we start in.
    const allowed = action.type === 'pick' || action.type === 'put' ? action.id : '';
    const avoid = supply.filter(([id]) => id !== allowed && isOpen(S, id));
    function safe(a, b) {
      for (const [id, s] of avoid) {
        const from = distanceTo(id, a.x, a.z);
        const near = s.reach + 0.03;
        const n = Math.ceil(distance(a, b) / 0.24);
        let outside = from >= near;
        for (let i = 1; i <= n; i++) {
          const d = distanceTo(id, a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n);
          if (d >= near) outside = true;
          else if (outside || d < from - 0.02 || i === n) return false;
        }
      }
      return ray(S, a, b);
    }
    function search(careful) {
      const pass = careful ? safe : (a, b) => ray(S, a, b);
      const straight = goals.filter(g => pass(start, g)).sort((a, b) => distance(start, a) - distance(start, b))[0];
      const optimistic = Math.min(...goals.map(g => distance(start, g)));
      if (straight && distance(start, straight) <= optimistic + 0.45) return [straight];
      const label = careful ? allowed : 'solids only';
      let graph = graphs.get(label);
      if (!graph) {
        const forbidden = new Set(careful ? avoid.map(([id]) => id) : []);
        const nodes = stations.filter(([id, s]) => isOpen(S, id) && s.solid).flatMap(([id, s]) => {
          const extra = forbidden.has(id) ? s.reach + 0.07 : 0.53;
          return [-1, 1].flatMap(dx => [-1, 1].map(dz =>
            point(s.x + dx * (s.solid.w / 2 + extra), s.z + dz * (s.solid.d / 2 + extra))));
        }).filter(p => distance(p, resolve(S, p.x, p.z)) < 1e-5 && (!careful || avoid.every(([id, s]) => distanceTo(id, p.x, p.z) >= s.reach + 0.03)));
        const edges = nodes.map((a, i) => nodes.map((b, j) => i !== j && pass(a, b) ? distance(a, b) : Infinity));
        graph = { nodes, edges };
        graphs.set(label, graph);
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
      if (!end) return null;
      const path = [end];
      while (last !== -1) { path.unshift(nodes[last]); last = parent[last]; }
      return path;
    }
    return search(true) || search(false) || [];
  };
}

function goals(id) {
  const s = STATIONS[id];
  const x = s.solid.w / 2 + s.reach - 0.1, z = s.solid.d / 2 + s.reach - 0.1;
  return [point(s.x - x, s.z), point(s.x + x, s.z), point(s.x, s.z - z), point(s.x, s.z + z)];
}

function valid(S, bot, p) {
  const a = bot.action;
  if (!a || S.time > bot.until) return false;
  const { type, id, item, target } = a;
  if (type === 'pad') return padVisible(S, id) && S.wallet > 0;
  if (type === 'pile') return S.piles[id] > 0;
  if (type === 'put') return p.carry.includes(item) && S.machines[id].in < STATIONS[id].maxIn;
  if (type === 'serve') return S.guests.some(g => g.st === 'wait' && g.pool === id && p.carry.includes(g.want.item));
  return p.carry.length < playerCapacity(S) && itemCount(p.carry, item) < target && (S.sources[id]?.n || S.machines[id]?.out);
}

function choose(S, bot, bots, upgradesEnabled, padsEnabled) {
  const p = S.players[bot.id], cap = playerCapacity(S);
  const others = bots.filter(b => b !== bot);
  const factoryBot = bots.length > 1 && S.unlocked.juicer && bot === bots[0];
  const runnerBot = bots.length > 1 && S.unlocked.juicer && !factoryBot;
  const claimed = (type, id) => others.some(b => b.action?.type === type && b.action.id === id && valid(S, b, S.players[b.id]));
  const poolDemand = {}, need = {}, teammate = {}, waiting = {};
  for (const g of S.guests) if (g.st === 'wait') {
    const n = g.want.qty - g.want.got, item = g.want.item;
    poolDemand[g.pool] ??= {};
    poolDemand[g.pool][item] = (poolDemand[g.pool][item] || 0) + n;
    need[item] = (need[item] || 0) + n;
    waiting[item] = (waiting[item] || 0) + 1;
  }
  const waiter = S.helpers.filter(h => h.role === 'waiter');
  for (const a of [...others.map(b => S.players[b.id]), ...waiter]) for (const i of a.carry) teammate[i] = (teammate[i] || 0) + 1;
  // Buy a useful level only when its price is a modest part of current income.
  if (upgradesEnabled && S.unlocked.tree2) {
    const limit = Math.max(0, S.earned * 0.18);
    const levels = [ ['basket', 2], ['shoes', 3], ['soil', 2], ['machines', 3], ['service', 3], ['helpers', 2] ];
    for (const [id, max] of levels) {
      if (id === 'helpers' && S.helpers.length < 2 || id === 'machines' && !S.unlocked.juicer) continue;
      const lv = S.upgrades[id] || 0, price = UPGRADES[id].costs[lv];
      if (lv < max && price < limit && price <= S.wallet && (S.unlocked.melons || lv < 2)) {
        if (buyUpgrade(S, id)) break;
      }
    }
  }
  const affordable = !padsEnabled ? [] : pads.filter(id => padVisible(S, id) && !claimed('pad', id) &&
    S.wallet >= UNLOCKS[id].cost - (S.pads[id] || 0));
  if (affordable.length) {
    const id = affordable.reduce((a, b) => UNLOCKS[a].cost < UNLOCKS[b].cost ? a : b);
    return { type: 'pad', id, goals: [UNLOCKS[id].pad] };
  }
  let best = -Infinity, action;
  function offer(type, id, value, g, item, target) {
    if (claimed(type, id)) return;
    const cost = 0.9 + Math.min(...g.map(pos => distance(p, pos))) / playerSpeed(S);
    const score = value / cost;
    if (score > best) { best = score; action = { type, id, goals: g, item, target }; }
  }
  for (const [id, n] of Object.entries(S.piles)) if (n && (!S.unlocked.otter || n >= 24)) {
    offer('pile', id, !S.unlocked.otter ? n * 1.1 : n * 0.24, [STATIONS[id].pile]);
  }
  for (const [id, orders] of Object.entries(poolDemand)) {
    let value = 0;
    for (const [item, n] of Object.entries(orders)) value += Math.min(n, itemCount(p.carry, item)) * ITEMS[item].price;
    if (value) offer('serve', id, value * (factoryBot ? 1.5 : runnerBot ? 2.6 : 2.1), goals(id));
  }
  for (const [id, m] of supply) if (S.machines[id]) {
    const n = Math.min(itemCount(p.carry, m.from), m.maxIn - S.machines[id].in);
    const rawValue = m.from === 'orange' && (need.orange || 0) > (teammate.orange || 0) ? 0.3 : 1;
    if (n) offer('put', id, (ITEMS[m.to].price * (1 + n) / m.need) * rawValue * (factoryBot ? 1.7 : runnerBot ? 0.82 : 1.05), goals(id), m.from);
  }
  if (p.carry.length < cap) {
    for (const [id, s] of supply) {
      const n = S.sources[id]?.n || S.machines[id]?.out;
      if (!n) continue;
      const item = s.item || s.to;
      const own = itemCount(p.carry, item), abroad = teammate[item] || 0;
      let target = Math.max(0, (need[item] || 0) - abroad - own);
      let price = ITEMS[item].price * (factoryBot ? 0.52 : runnerBot ? 0.7 : 0.62);
      if (s.type === 'source') for (const [prod, machine] of Object.entries(factory)) {
        const m = STATIONS[machine], b = S.machines[machine];
        if (!b || m.from !== item || b.out >= m.maxOut) continue;
        const short = (need[prod] || 0) - (teammate[prod] || 0) - itemCount(p.carry, prod) - b.out - b.in / m.need;
        const stock = Math.min(m.maxIn - b.in, Math.max(0, Math.ceil((short + (factoryBot ? 1.25 : 0)) * m.need)));
        if (stock > 0) {
          target += Math.max(0, stock - own - abroad);
          price = Math.max(price, (ITEMS[prod].price / m.need) * (factoryBot ? 0.97 : runnerBot ? 0.36 : waiter.length ? 0.75 : 0.52));
        }
      }
      const canPick = Math.min(n, target, cap - p.carry.length);
      if (canPick > 0) offer('pick', id, price * (canPick + 0.6), goals(id), item, own + canPick);
    }
  }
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

// saved: where to start; padsToo: false: nothing is unlocked on the way
export function play({ saved, count = 1, seed = 1, upgrades = true, padsToo = true, limit = 7200, debug = false } = {}) {
  const S = createState(saved), rng = rngOf(seed), nav = navigator(), purchases = [], shells = [];
  const bots = Array.from({ length: count }, (_, i) => ({ id: `bot${i + 1}`, ready: i * 0.12, at: 0, path: [] }));
  for (const [i, bot] of bots.entries()) addPlayer(S, { id: bot.id, name: `Bot ${i + 1}`, color: COLORS[i] });
  let debugAt = 0;
  for (let i = 0; i < limit * 24 && !S.done; i++) {
    for (const b of bots) {
      const p = S.players[b.id];
      if (!valid(S, b, p)) {
        if (b.action) { b.action = null; b.ready = S.time + 0.075; }
        if (S.time + 1e-6 < b.ready) continue;
        b.action = choose(S, b, bots, upgrades, padsToo);
        if (!b.action) { b.ready = S.time + 0.25; continue; }
        b.path = nav(S, p, b.action.goals, b.action); b.at = 0; b.layout = Object.keys(S.unlocked).length;
        b.until = S.time + 15;
      } else if (b.layout !== Object.keys(S.unlocked).length) {
        b.path = nav(S, p, b.action.goals, b.action); b.at = 0; b.layout = Object.keys(S.unlocked).length;
      }
      while (b.at < b.path.length && distance(p, b.path[b.at]) < 0.025) b.at++;
      if (b.at < b.path.length) {
        const aim = b.path[b.at], dx = aim.x - p.x, dz = aim.z - p.z, speed = playerSpeed(S);
        const move = Math.max(distance(p, aim), speed * dt);
        const next = walk(S, p, point(dx / move, dz / move), speed, dt);
        movePlayer(S, p.id, { ...next, ry: Math.atan2(dx, dz), moving: true });
      } else {
        movePlayer(S, p.id, { x: p.x, z: p.z, ry: p.ry, moving: false });
      }
    }
    for (const e of step(S, dt, rng))
      if (e.e === 'unlock' || e.e === 'upgrade') purchases.push({ time: S.time, ...e });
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
  return { S, time: S.time, purchases, shells, gap: Math.max(gap, S.time - prev) };
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const args = process.argv.slice(2), count = Number(args[0] || 1), seed = Number(args[1] || 1);
  if (![1, 2].includes(count) || !Number.isSafeInteger(seed)) {
    console.error('Usage: .runtime/node scripts/balance.mjs [1|2] [seed] [--no-upgrades] [--debug]');
    process.exitCode = 2;
  } else {
    const result = play({ count, seed, upgrades: !args.includes('--no-upgrades'), debug: args.includes('--debug') });
    for (const p of result.purchases) {
      const what = p.e === 'unlock' ? UNLOCKS[p.id].name : `${UPGRADES[p.id].name} ${p.level}`;
      console.log(`${stamp(p.time)}  ${p.e.padEnd(7)}  ${what} (${p.id})`);
    }
    console.log(`Longest purchase gap: ${stamp(result.gap)} (${result.gap.toFixed(1)} s)`);
    console.log(`${result.S.done ? 'Statue' : 'Not finished'}: ${stamp(result.time)} (${result.time.toFixed(1)} s), ${count} bot(s), seed ${seed}`);
    if (!result.S.done) process.exitCode = 1;
  }
}
