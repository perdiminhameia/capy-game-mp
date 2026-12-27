// Fills a public server with simulated players and tells how it keeps up: load.mjs <http(s) address> [players] [seconds] [--spread]
// Four per room; they walk, meet, buy and send faces like people do. --spread: every five players claim an address of their own, which only a server
// reached over loopback believes (through an SSH tunnel to its port); without it at most 40 players and 20 new rooms per hour fit.
import { WebSocket } from '../vendor/ws/wrapper.mjs';
import { PROTOCOL, COLORS, EMOTES, UPGRADES } from '../shared/config.js';
import { PLAYER_NAMES, ROOM_NAMES } from '../shared/names.js';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const spread = process.argv.includes('--spread');
const [base, players, seconds] = [new URL(args[0] ?? 'http://127.0.0.1:8377').origin, Number(args[1] ?? 100), Number(args[2] ?? 60)];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const headersOf = (n) => (spread ? { 'X-Forwarded-For': `198.51.${100 + (n >> 8)}.${n & 255}` } : {});

const people = [];
const refused = {};
const lost = {}; // close codes of connections that ended too early
let measuring = false;
let done = false;
for (let first = 0; first < players; first += 4) {
  const res = await fetch(`${base}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headersOf(first >> 4) }, body: JSON.stringify({ name: pick(ROOM_NAMES) }) });
  const { id: room, error } = await res.json();
  if (!room) throw new Error(`no room: ${res.status} ${error}`);
  for (let n = first; n < Math.min(players, first + 4); n++) {
    const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/ws`, { headers: headersOf(1000 + Math.floor(n / 5)) });
    const p = { ws, angle: Math.random() * 6, snaps: 0, gaps: [], last: 0, pings: [], sent: new Map() };
    people.push(p);
    ws.on('open', () => ws.send(JSON.stringify({ t: 'join', v: PROTOCOL, id: `load-${Date.now()}-${n}`, name: pick(PLAYER_NAMES), color: pick(COLORS), room })));
    ws.on('message', (data) => {
      const m = JSON.parse(data);
      if (m.t === 'welcome') p.in = true;
      if (m.t === 'err') refused[m.code] = (refused[m.code] ?? 0) + 1;
      if (m.t === 'pong' && measuring) p.pings.push(performance.now() - p.sent.get(m.n));
      if (m.t !== 'snap') return;
      const t = performance.now();
      if (measuring) { p.snaps += 1; if (p.last) p.gaps.push(t - p.last); }
      p.last = t;
    });
    ws.on('error', (err) => { refused[err.message] = (refused[err.message] ?? 0) + 1; });
    ws.on('close', (code) => { p.closed = true; if (!done) lost[code] = (lost[code] ?? 0) + 1; });
  }
  await wait(100);
}
let n = 0;
const moving = setInterval(() => {
  n += 1;
  for (const p of people) {
    if (!p.in || p.closed) continue;
    p.angle += 0.06;
    p.ws.send(JSON.stringify({ t: 'move', x: +(Math.cos(p.angle) * 4).toFixed(2), z: +(-5 + Math.sin(p.angle) * 5).toFixed(2), ry: +p.angle.toFixed(2), moving: true }));
    if (n % 80 === 0) { p.sent.set(n, performance.now()); p.ws.send(JSON.stringify({ t: 'ping', n })); }
    if (Math.random() < 0.002) p.ws.send(JSON.stringify({ t: 'emote', k: pick(EMOTES) }));
    if (Math.random() < 0.002) p.ws.send(JSON.stringify({ t: 'buy', id: pick(Object.keys(UPGRADES)) }));
  }
}, 50);
await wait(5000);
const bytes = () => people.reduce((sum, p) => sum + (p.ws._socket?.bytesRead ?? 0), 0);
const before = bytes();
measuring = true;
await wait(seconds * 1000);
measuring = false;
done = true;
clearInterval(moving);
const at = (list, q) => { list.sort((a, b) => a - b); return Math.round(list[Math.floor(list.length * q)] ?? -1); };
const inside = people.filter((p) => p.in && !p.closed);
const gaps = people.flatMap((p) => p.gaps);
const pings = people.flatMap((p) => p.pings);
console.log(JSON.stringify({
  asked: players, playing: inside.length, refused, lost,
  snapshotsPerSecond: +(people.reduce((s, p) => s + p.snaps, 0) / seconds / Math.max(1, inside.length)).toFixed(2),
  gapMs: { median: at(gaps, 0.5), p99: at(gaps, 0.99), worst: at(gaps, 0.99999) }, pingMs: { median: at(pings, 0.5), p99: at(pings, 0.99) },
  kBPerSecondEach: +((bytes() - before) / seconds / Math.max(1, inside.length) / 1000).toFixed(1),
}, null, 1));
for (const p of people) p.ws.close();
await wait(1000);
process.exit();
