# Capybara Springs: specification and contracts

A cosy 3D co-op browser game for two phones (Safari/Chrome, portrait) on the home Wi-Fi. One shared hot spring:
shared wallet, unlocks and upgrades. Either player can play alone; joining and leaving happen at any time.
No losing, no angry guests. One thumb: drag anywhere to walk, everything else happens by standing nearby.
All text in English. No external requests at runtime (no CDNs, fonts, analytics); art is made in code.

Loop: pick oranges → press juice / steam eggs / make melon ice → serve guests in pools → coins pile up beside the
pool → walk over them → stand on pads to unlock → helpers take over chores → golden capybara statue (all unlocked;
celebration, then endless play). Target: 20–30 minutes for one attentive player, with something new every 1–2 min.

## Stack
Plain ES modules, no build step, no package manager. Node: `.runtime/node` (not on PATH). `three` is vendored at
`client/vendor/three.min.js`, addons in `client/vendor/addons/` (RoundedBoxGeometry.js, BufferGeometryUtils.js), and
mapped by an importmap in index.html (`three` → `/vendor/three.min.js`). `ws` is vendored at `vendor/ws` (`import { WebSocketServer } from
'../vendor/ws/wrapper.mjs'`). Browser tests: `scripts/pw.mjs` (Playwright WebKit and Chromium). Adding dependencies is not allowed.
URLs: `/` = client/index.html, `/shared/*` = shared/, everything else = client/.

`shared/config.js` holds layout and balance; `shared/move.js` holds walking and collisions. Both run in browser and Node.

## State `S` (plain JSON data; the server owns it)
```
S = {
  time,                      // seconds simulated
  wallet, earned,            // coins now (integer), coins ever earned
  unlocked: {[unlockId]: true}, pads: {[unlockId]: paid},   // paid: coins poured so far (integers)
  upgrades: {[upgradeId]: level},
  players: {[pid]: {id, name, color, x, z, ry, moving, carry: [itemId…], emote: null | {k, until}}},
  helpers: [{id, role: 'cashier'|'picker'|'waiter', x, z, ry, moving, carry: [itemId…]}],
  guests:  [{id, kind, pool, seat, x, z, ry, st: 'walk'|'wait'|'happy'|'leave', want: null|{item, qty, got}, mood}], // mood 1→0
  sources: {[stationId]: {n, p}},          // n ready, p 0..1 progress of the next one
  machines:{[stationId]: {in, out, p}},    // p 0..1 progress of the current one
  piles:   {[poolId]: coins},
  done: false                // true once `statue` is unlocked
}
```
`ry`: heading in radians, 0 faces +z (towards the camera), `Math.atan2(dx, dz)`. Ids are strings. `S` may carry extra
fields prefixed `_` (private to the simulation), never sent to clients.

## `shared/sim.js` (task SIM)
```
createState(saved?) → S            // saved: result of serialize(); tolerates missing/unknown/invalid fields
addPlayer(S, {id, name, color}); removePlayer(S, id)       // a leaver's carried items simply vanish
movePlayer(S, id, {x, z, ry, moving})  // accepts a client's position; clamps by speed since the last accepted one and by resolve()
buyUpgrade(S, upgradeId) → boolean
dropCarry(S, id)                   // empties the player's hands into the compost basket; ignored away from it
emote(S, id, k)                    // shows for 2.5 s
step(S, dt, rng = Math.random) → Event[]   // advances everything; also returns events queued by the calls above
serialize(S) → plain object        // progress only: wallet, earned, unlocked, pads, upgrades, machines, piles, time, done
view(S) → S without `_` fields, numbers rounded to 2 decimals   // what clients get
awayCoins(S, seconds) → integer    // modest; 0 without helpers; capped at 2 h; does not mutate
```
Rules
- A player near a source with free hands picks one item every 0.18 s; near a machine gives matching input and takes output
  at the same pace; near a pool gives a waiting guest what it wants. Never picks and gives back in a loop.
- Hands hold mixed items up to `playerCapacity`. Coins do not use hands. Walking within PILE_REACH of a pile collects it all.
- Compost basket (`STATIONS.compost`, bottom-left corner, from the start): the only way to get rid of things nobody wants.
  Next to it a button offers to throw away everything in the hands; only the tap does it. It costs nothing. When full hands
  have had no taker for 5 s (`handsStuck`), the guide points to it.
- Pads: after standing 0.35 s inside PAD_RADIUS, the wallet pours in at about cost/1.6 s (at least 25 coins/s), whole coins; partial payments stay.
  When a solid appears on someone, resolve() pushes them out.
- Guests appear at GATE as seats free up, walk (never through pools), hop into a free seat, want 1–3 (later up to 4) of an
  unlocked product, newer products more likely. Mood falls to 0 in about 45 s and stays: they wait forever.
  Once served: st 'happy' 3–4 s, coins = price×qty + tip (up to +60 % at mood 1, 0 at mood 0, raised by `service`) go to the pile, then they leave.
- The first guest arrives within 3 s and wants 1 orange; the first unlock is reachable in about 1 minute.
- Helpers: the cashier empties piles into the wallet; pickers carry raw goods to the machines that need them; waiters carry
  products (and oranges) to guests. They never block or get stuck, and never idle when their job has work.
Events (each has `e`, and `x,z` where it happens):
`pick{pid|hid,item,src}` `put{pid|hid,item,to}` `serve{pid|hid,item,guest}` `pay{pool,amount,tip}` `collect{pid|hid,pool,amount}`
`toss{pid,items}` `made{item,at}` `unlock{id}` `upgrade{id,level}` `emote{pid,k}` `pour{id,pid}` (at most 8/s per player) `done{}` `join{pid,name}` `leave{pid,name}`

## Protocol (WebSocket `/ws`, JSON text; task SRV)
Client → server
`{t:'join', v, id, name, color}` id: random, kept in localStorage; the same id reconnecting replaces the old socket
`{t:'move', x, z, ry, moving}` up to 20/s · `{t:'buy', id}` · `{t:'drop'}` · `{t:'emote', k}` · `{t:'ping', n}`
Server → client
`{t:'welcome', v, you, S, away}` away: coins earned while nobody played (0 if none) · `{t:'snap', S, ev}` 12/s · `{t:'pong', n}`
`{t:'err', code}` code: 'version' | 'full' | 'bad'
The simulation steps at 24 Hz and pauses while nobody is connected.

## `client/world.js` (task 3D)
```
class World {
  constructor(canvas)                 // creates the renderer; throws if WebGL2 is missing
  setLocal(pid)                       // whom the camera follows
  resize(cssWidth, cssHeight, dpr)
  render(V, dt)                       // V: a view of S, already interpolated, the local player already predicted
  events(list, V)                     // visual effects for simulation events; just before render(V) of the same V
  reset()                             // on every welcome: forget effects and smoothing of the previous view
  screenOf(x, y, z) → {x, y, visible} // CSS pixels
}
```
Everything placed in the world is drawn by World, including guests' order bubbles, pad labels with the remaining cost, name tags,
coins, carried stacks, emotes. Menus, wallet, buttons, joystick and toasts are DOM (task UI).

## Client shell (task UI)
index.html, style.css, main.js, net.js, input.js, hud.js, audio.js. `tests/fixtures.js` has ready-made views.
