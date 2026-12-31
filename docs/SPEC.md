# Capybara Springs: specification and contracts

A cosy 3D co-op browser game for two phones (Safari/Chrome, portrait) on the home Wi-Fi. One shared hot spring:
shared wallet, unlocks and upgrades. Either player can play alone; joining and leaving happen at any time.
No losing, no angry guests. One thumb: drag anywhere to walk, everything else happens by standing nearby.
All text players read is Brazilian Portuguese (rule in `AGENTS.md`). No external requests at runtime (no CDNs, fonts, analytics); art is made in code.

Loop: pick oranges → press juice / steam eggs / make melon ice → serve guests in pools → coins pile up beside the
pool → walk over them → stand on pads to unlock → helpers take over chores → golden capybara statue (all unlocked;
celebration, then endless play). Target: about 30 minutes for one attentive player, with something new every 1–2 min.
`PACE` in `shared/config.js` sets how fast everything goes at once (walking, guests and their patience, helpers, growing, machines, handing over).

## Places
A room is in one of the `PLACES` (`shared/config.js`): spring, the garden above, and summer, the beach (`shared/summer.js`). Each is a game of
its own: coins, unlocks, upgrades, helpers, guests. Players, their clothes, jobs, payments and shells belong to the room and travel along.
- A place opens for a room when the one named by its `after` was finished there (its `ending` is unlocked). Everybody in the room may play there.
- Whoever makes a room chooses where it begins: spring (level 1, `PLACES[…].number`) or the beach (level 2), with nothing finished before. `room.json` then says
  `place: 'summer'` (left out: spring), and the new state `open: ['summer']`: the places open in this room without the one before being finished. `S.open` is in the view (always a
  list) and in the save (only when not empty). In such a room spring is open too, and begins at its beginning. In all other rooms the beach still has to be earned.
  A room may begin in autumn (level 3) as well: `place: 'autumn'` and `open: ['summer', 'autumn']`. Where a place is open like this, so are all before it: the list names each of them but spring,
  which always is, in the order of `PLACES`; one that names only autumn is completed when it is read. In all other rooms autumn opens when the beach is finished.
  The first room at home begins in spring. No message of a phone says anything about `open`; `room.json` and the save each are enough to keep it open (an older version drops it
  from the save). A `room.json` with a place this version doesn't know is still a room, taken as one that began in spring. The top of a save is a whole spring, also when nobody was there yet.
- Somebody chooses another open place (`travel`): `S.trip` is set and everybody sees who asked and how long it takes (`TRIP_SECONDS`). Anybody may stop it
  (`stay`); after that nobody can ask again for 5 s. When the time is up the whole room is there: `S` is now that place's state, everybody stands at its
  `spawn` with empty hands and the event `arrive` comes. The place that was left is kept exactly as saves keep it, and stands still. Arriving is like
  loading a save: new guests, full trees. Somebody who always says no keeps the room where it is: people who play
  together agree. Right after an arrival anybody may ask for the way back. The trip goes on when who asked for it leaves the room or somebody is idle; with nobody left in the room it is off.
- Each place has its own clock: `S.time` jumps at the arrival, also backwards. A snapshot never mixes places: what happened before the journey is told with the last
  state of the old place, and whoever is too slow for that never hears of it.
- `S.place` is the id of the place (missing: spring), `S.doneIn` the ids of the places finished in this room, `S.trip` null or `{to, by: pid, left}`
  (seconds left). `move`, `buy` and `drop` name the place they are meant for (`in`, missing: spring); others are ignored: they were on their way during the journey.
- Saves: the fields of `serialize()` stay spring's, wherever the room is, so old versions and tools read them as ever; `place` says where the room is and
  `places: {summer: {…the same fields…}}` holds the others. Old saves have neither. Something unusable in `places` is only that place's loss, never spring's.
  A trip that has not arrived is not saved; the arrival is, at once. A version without places reads the spring, but its next save forgets the others;
  from now on places a version doesn't know stay in the save as they are (so their ids are only letters a-z). A version without autumn therefore keeps all of it, and its name in `open`;
  only `place` it forgets: a room that stood in autumn is in spring then, also after the way back to a newer version.
- Benches and ovens (autumn, rules in `docs/AUTUMN.md`) hold the players' work and are kept like machines, in saves and over journeys: `benches` and `ovens` are fields of a place's progress only
  where the place has such stations, so nothing new is in the saves of spring and the beach. What makes no sense is left out alone: unknown pizzas, parts that `for` doesn't need
  (with `for` null: that not all pizzas share), a part twice, more than an oven takes, stations that are not open. A bench with every part of its pizza has the raw pizza. The guests are new after loading, so a bench may turn to another pizza as ever; no part is lost by that.
- Feasts (autumn, the giant pizza) are kept too: `feasts` in the progress of a place that has a table for them: `st`, `need`, `has`, `x`, `p`, `left`. An order in progress comes back where it was with everything given, without a second bell; its six guests
  come again from the gate. `eat` in a save means paid and is loaded as `away`; a cart that has arrived before its coins were paid is saved as still arriving (`toTable`, at the table), so they come once, never twice. What makes no sense is put right alone: an unknown state with parts needed is `order`,
  a cart off its lane stands where its state begins, nothing is needed that no open source has. Coins on the long table are kept like those of all pools.
- Groups (autumn): at a pool with `group: true` 2 or 3 guests share one order. All have `group`, the id of the first; who has arrived sits (`sit`, `want` null) until all have, then the first alone is `wait` and has the `want`.
  Guests are never in saves.
- Coins earned while nobody played are those of the place the room is in.
- Layouts: a place in `LAYOUTS` (the beach) stands differently from room to room. It has lists of parts (the beach: pools, chairs and breading table; trees, kitchen and the vendor's pad),
  and `S.layouts` `{summer: '3.7'}` names one of each by number for this room (10 x 14 of them, `shared/summer-layouts.js`; 0 is as in `shared/summer.js`). A room gets it by chance when it is
  made (`newLayouts()`) and keeps it for good: `layouts` in its `room.json`, which is written once, before anybody can enter; it is also in the view and in the save, for the case that only the
  save is left, and room.json wins. A room without either, from before there were any (and the first room at home, which nobody makes), or with one that this version doesn't know, stands as ever; an unknown one stays where it is. Always ask `placeOf(S)` where things are, never `PLACES`: for the same layout it
  is always the same object, which `sim.js` and `World` go by. Sea, pier, net, truck, vendor's way, gate, start, castle, compost, helpers' pads and the order of the unlocks are the same everywhere.
  The numbers mean the same for ever: parts are only added, at the end. `tests/places-layouts.test.js` checks every combination: gaps of 1 m or more between everything, free marks, coins and
  pads, counters out of reach of each other, nothing to read behind a palm, everybody finds the way. Changing solids or reaches at the beach means running it, and balance with `--layout`.
  Another season gets layouts by its own entry in `LAYOUTS`. Is it also in `LATE_LAYOUTS` (autumn; never the beach), a room without a layout for it and without progress there draws one when it first arrives, once:
  it is told with the arrival and is in every save from then on, always together with the progress there; `room.json` stays as it was written and says nothing about that place, so the save counts. Rooms with progress there but no layout see the place as written.
- New kinds of stations: `sea` is only a collision box; a `vendor` is a source that walks: up and down its `path`, standing still while a player who plays
  is within `stop`; its goods are `S.sources[id]`, its place `S.movers[id]` `{x, z, ry, moving}`. Not solid, helpers don't take from it. It hands out only to
  who stops beside it, as everything does (see Rules). A place without vendors has no `S.movers`.
- A `truck` comes along the promenade from x = `from`, stops at its `x` and stays until its `load` pieces are taken, reverses out the way it came
  (still facing where it wants to go, so it never drives through the guests at the gate), waits there for `pause` s / PACE and comes again. It honks (event `honk`) when it starts to come and once more when it stands; everybody hears both, wherever they are, louder than anything else. It stands beyond the walkable area and
  never pushes anybody. `S.movers[id]` `{x, z, ry, moving, here}`: it hands out, over the fence, only while `here`; `S.sources[id].n` is what is left on it, 0 while it leaves and is away.
  Guests order what comes from a truck only while more of it is about (on the truck, also on its way here, in machines, in hands) than already ordered, and never more than that:
  a queue for something that is not there would block the seats. When some is thrown away, who ordered it waits for the next truck.
- A `net` is a source that grows `boost` times as fast while a player who plays (`PLAYING`) stands still within its reach. `soil` helps it like everything that grows.
- Shade: pools with `shade` (beach chairs) have `S.shades[id]` `{x, mark, ok}`: where the parasol and the mark stand along the chairs (metres from the centre). The mark moves
  slowly to and fro (`SHADE`, by the clock of the place, each chairs' at another moment). Whoever stands still on the mark (within `SHADE.reach` of centre x + `mark`, `SHADE.back` behind the back edge, on the side of the sea) brings the parasol there, wherever it is; two are
  twice as fast. While it is `ok` (not farther than `SHADE.near` from the mark), guests served there add `tip` times the price to their tip, however long they waited: it is the same `pay` event with a bigger `tip`.
  In the sun they are like guests in a pool: nothing gets worse, nobody leaves. The second chairs, nearer to the sea, give more, as they are farther to walk to. A helper `shader` goes where
  the parasol is farthest off, once it is no longer `ok`, pushes it all the way at its foot, and rests like the others.
- Trucks, nets and parasols are not in saves: arriving and loading begin with a full truck on its way, a full net and parasols on their marks, like the full trees. Nothing somebody has paid
  or worked for gets lost with them, only a few pieces that come back within seconds; machines, which hold the players' work, are kept as ever.
- Savings box: an unlock with `fills` (the beach's castle) can be paid into almost from the start, but nobody has to: it holds nothing up and may be left entirely to the end. It takes only
  so much (`padLimit`): the shares in `fills` of what is unlocked, whatever the order; the whole `cost` once everything else is unlocked, so it always comes last. Full for now its pad says "Cheio por agora".
  Coins in it don't come back. More than the limit, from an older save, stays and waits. The castle stands from the start (solid, without `unlock`) as a heap of sand; every time somebody fills it, whatever was opened first, it gets one more
  of its 15 pieces (`padPieces`, event `piece`), and the last coins make the 16th. Only the newly made pieces rise with a bounce and sand; finishing adds sparks and confetti. Fresh views show all pieces at once. Its pad lies in front of it. One hint tells about it, after the fourth unlock.
- Balance of the beach: one practice player who leaves the castle to the end finishes in about 40 minutes, the last 5 of them for the castle, two at least 25 % sooner; filling it as early as possible takes one about 7 minutes longer. Everything else comes about every two minutes, and every new dish raises the income. Looking after the shade
  earns one person alone clearly more than the time it takes, and the second chairs raise the income of one by 8 % or more (`tests/places-balance.test.js`, `tests/places-shade.test.js`).
- The beach's ending: golden hour and fireworks for about 20 s; the camera looks up to the sea for the first 8 s, walking brings it back.
- `ending` unlocked: `done`, as in spring; `prize` is the hat that comes with it, kept for each place like spring's. `fetches` lists what pickers bring to machines.
- `menu` lists what guests order, `many` how many of it, `first` the first guest's order; `guests` and `helpers` name what they look like;
  `flies` lists the roles that go straight, over everything (the macaw).
- A picker brings only what `fetches` names to machines (at the beach: coconuts); everything else, also between two machines, stays the players' work, except serving. So at the beach
  the helpers alone soon stand still: the seats fill with guests who want what only players make.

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
  players: {[pid]: {id, name, color, x, z, ry, moving, carry: [itemId…], emote: null | {k, until},
             look: {hat, shirt, shoes}, jobs, pay: [{n, amount, open, place}]}},   // look: ids of shared/wardrobe.js or null; jobs: 0 to 3 useful
             // jobs since the last payment; pay: payments the phone has not confirmed yet (n: its own name for ever; open: number of the thing opened in its place, 0 after the ending)
  helpers: [{id, role: 'cashier'|'picker'|'waiter'|'shader', x, z, ry, moving, carry: [itemId…], rest}],   // rest: having a break
  guests:  [{id, kind, pool, seat, x, z, ry, st: 'walk'|'sit'|'wait'|'happy'|'leave', want: null|{item, qty, got}, mood, group}], // mood 1→0
             // group: only at tables: the id of the group's first guest, who alone orders; the others stay in 'sit' until they are happy together
  sources: {[stationId]: {n, p}},          // n ready, p 0..1 progress of the next one
  machines:{[stationId]: {in, out, p}},    // p 0..1 progress of the current one
  benches: {[stationId]: {for, has: [part…], out}},  // for: the pizza being built or null, out: the raw pizza that is ready or null; only in places that have some
  ovens:   {[stationId]: {in: [raw…], out: [pizza…], p}},   // baked one after the other, p of the first; only in places that have some
  feasts:  {[stationId]: {st: 'away'|'order'|'toOven'|'bake'|'toTable'|'eat', need: {[part]: n}, has: {[part]: n}, x, p, left}},   // the giant pizza: x where its cart is, p of the baking, left until the next bell; only in places that have some
  piles:   {[poolId]: coins},   // also of feast tables
  done: false,               // true once the place's `ending` is unlocked (`statue`, `castle`)
  place, doneIn: [placeId…], open: [placeId…], trip: null | {to, by: pid, left},   // see Places; whoever asked (`by`) may have left meanwhile
  movers:  {[stationId]: {x, z, ry, moving, here}}   // vendors and trucks (`here`: only trucks); only in places that have some
  shades:  {[poolId]: {x, mark, ok}}           // only in places that have some
  layouts: {[placeId]: '3.7'}                  // how the places stand in this room; empty in rooms from before layouts
}
```
`ry`: heading in radians, 0 faces +z (towards the camera), `Math.atan2(dx, dz)`. Ids are strings. `S` may carry extra
fields prefixed `_` (private to the simulation), never sent to clients.

## `shared/sim.js` (task SIM)
```
createState(saved?, begins = 'spring', layouts = {}) → S   // layouts: for a new room, see Layouts; saved: result of serialize(); tolerates missing/unknown/invalid fields; begins: where the room was made to begin
addPlayer(S, {id, name, color, look}); removePlayer(S, id) // a leaver's carried items simply vanish, jobs and pay are there again when they return
wear(S, id, look)                  // unknown clothes are left out
gotShells(S, id, [n…])             // the phone has these payments
movePlayer(S, id, {x, z, ry, moving})  // accepts a client's position; clamps by speed since the last accepted one and by resolve()
buyUpgrade(S, upgradeId) → boolean
dropCarry(S, id)                   // empties the player's hands into the compost basket; ignored away from it
emote(S, id, k)                    // shows for 2.5 s
startTrip(S, id, to) → boolean     // to another open place, unless a trip is on or somebody said no less than 5 s ago
stopTrip(S, id) → boolean
step(S, dt, rng = Math.random) → Event[]   // advances everything; also returns events queued by the calls above
serialize(S) → plain object        // progress only: wallet, earned, unlocked, pads, upgrades, machines, piles, time, done, benches, ovens and feasts where there are some; open, layouts, place and places if needed
view(S) → S without `_` fields, numbers rounded to 2 decimals   // what clients get
awayCoins(S, seconds) → integer    // modest; 0 without helpers; capped at 2 h; does not mutate
```
Rules
- Taking and putting down is for who stops: walking past a tree, a counter or a vendor changes nothing in the hands. Stopped is who doesn't get anywhere, also with the thumb still
  on the screen (walking against a counter). Serving guests and collecting coins happen in passing too.
  Exactly: 0.1 s after the phone said `moving` false (a thumb that turns around passes the middle), or as soon as two packets in a row brought it less than a quarter of the way
  it could have gone (0.13 to 0.2 s; so strolling with the thumb nearly in the middle is standing). Packets are the clock: a gap between them says nothing, the last word counts.
  Whoever comes back over a new connection stands until the phone says otherwise.
- A player near a source with free hands picks one item every 0.18 s / PACE; near a machine gives matching input and takes output
  at the same pace; near a pool gives a waiting guest what it wants. Never picks and gives back in a loop.
- Hands hold mixed items up to `playerCapacity`. Coins do not use hands. Walking within PILE_REACH of a pile collects it all.
- Compost basket (`STATIONS.compost`, bottom-left corner, from the start): the only way to get rid of things nobody wants.
  Next to it a button offers to throw away everything in the hands; only the tap does it. It costs nothing. When full hands
  have had no taker for 5 s (`handsStuck`), the guide points to it.
- Pads: after standing 0.35 s inside PAD_RADIUS, the wallet pours in at about cost/1.6 s (at least 25 coins/s), whole coins; partial payments stay.
  When a price goes down in an update, a pad paid beyond it unlocks at the next load and the rest returns to the wallet;
  a statue completed that way still sends `done`, so it is celebrated.
  When a solid appears on someone, resolve() pushes them out.
- Guests appear at GATE as seats free up, walk (never through pools), hop into a free seat, any one of all that are open by chance, want 1–3 (later up to 4) of an
  unlocked product, newer products more likely. Mood falls to 0 in about 45 s / PACE and stays: they wait forever.
  Once served: st 'happy' (3–4 s) / PACE, coins = price×qty + tip (up to +60 % at mood 1, 0 at mood 0, raised by `service`) go to the pile, then they leave.
- The first guest arrives within 3 s and wants 1 orange; the first unlock is reachable in about 1 minute.
- Helpers: the cashier empties piles into the wallet; pickers carry raw goods to the machines that need them; waiters carry
  products (and oranges) to guests. They never block or get stuck. After each delivery a picker or waiter, and a shader after each parasol, rests (`HELPER_REST`: 8, 14.5, 20, 25.5 s
  while 1, 2, 3, 4 people play), shown with a "Zz" bubble, so a spring never runs by itself and there is work for everybody. Somebody counts as
  playing until 30 s (`PLAYING`) after joining, walking, an emote or the compost basket; nobody playing is like one. The cashier never rests.
Events (each has `e`, see also Places: `trip{pid,to}` `stay{pid}` `arrive{place}` `honk{id}` `piece{id,n}`; and `x,z` where it happens):
`pick{pid|hid,item,src}` `put{pid|hid,item,to}` `serve{pid|hid,item,guest}` `pay{pool,amount,tip}` `collect{pid|hid,pool,amount}`
`toss{pid,items}` `made{item,at}` `unlock{id}` `upgrade{id,level}` `emote{pid,k}` `pour{id,pid}` (at most 8/s per player) `done{}` `join{pid,name}` `leave{pid,name}`

## Rooms
Up to `MAX_ROOMS` (5) rooms; each is a spring of its own (coins, progress, save) for up to `MAX_PLAYERS` (4) players.
A room is open, or locked with a code of exactly 4 digits. Rooms stay until somebody deletes them.
- The first room (id `first`, name `FIRST_ROOM_NAME`) always exists, is open, counts as one of the five and cannot be
  deleted. Its save stays at `data/save.json`, where it was before there were rooms.
- Every other room lives in `data/rooms/<id>/`: `room.json` `{version: 1, id, name, code: null | '1234', madeAt, place?, layouts?}` and its own
  `save.json` and `save.bak.json`, handled exactly like the first. The folder is built in `data/making/<id>/` and moved into
  place, never over another one, before the room exists for anybody; what a crash leaves in `data/making/` is removed at the
  next start. Ids are made by the server (8 characters a-z0-9). Folders whose `room.json` is missing or unusable are left
  alone, logged and not counted.
- Only a save that was read and makes no sense is unusable and set aside. One that cannot be read, also after some tries, is not
  touched: the first room refuses to start, another room is left out until the next start, and logged.
- Deleting needs an empty room (nobody connected) and, if it is locked, its code. The folder is moved to
  `data/deleted/<id>-<time>/`, never erased. If its last progress cannot be saved first, the room stays.
- Wrong codes: after 5 in a row for one room from one network address, every further try there (also a right one) is refused
  for 30 s, doubling with each further wrong try up to 10 min. Joining and deleting count together; a right code resets it.
  A missing code (none sent) is refused but not counted.
- One phone plays in one room: the same player id joining anywhere replaces its old socket, also in another room.
- Rooms simulate and save independently: trouble in one never reaches another.
- An invitation is `<base>/?room=<id>` plus `&code=<code>` when locked: whoever has the link can enter. `<base>` is the page's own
  origin, or `lan` from the welcome when the page was opened as localhost or 127.x.

## Wardrobe
Shells ("conchinhas") buy clothes (`shared/wardrobe.js`: 19 pieces for hat, shirt and shoes; free, 150, 400, 600, 800, one of 3000, and
two hats that are prizes: a beach hat for spring, a little sandcastle for the beach). Clothes only look nice. No real money, no surprise boxes, nothing that is bought makes anybody faster.
- Useful jobs are serving an item, putting one into a machine and collecting a pile, by somebody who is playing (`PLAYING`): much of it happens by
  itself to a phone put down in the right place. Picking and throwing away are not (else picking
  and composting would pay). Three of them (`JOBS`) since the last payment make somebody ready; more do not count.
- Whenever the players open something, everybody ready gets the same: 50 for the first thing, 10 more for each further one, 200 for the 16th,
  2000 for a whole spring, 2210 for the beach with its 17; every place counts from 50 anew. After the ending: 20 at most once a minute, after at least 5 happy guests. Who is not ready keeps
  counting for the next time. What a load unlocks pays nothing.
- Shells, clothes and what is worn belong to the person and live on the phone, as there are no accounts. The simulation offers a payment in the
  player's `pay` until the phone confirms it (`got`); the phone remembers the last 100 names (`seen`), so nothing is lost or counted twice. Jobs and
  payments of the last 20 people who left are remembered in memory; in public also while the room's state is let go, not over a restart. The server checks that worn clothes exist, not that they were earned: a
  cheat only gets a hat.
- The prize comes with the `done` event, to those who were paid for opening something in that room (`helped`) when they next see it finished, and to phones that saw an ending before there was a wardrobe (`celebrated…`).
- Trying on shows only on one's own screen. While the wardrobe is open the camera comes close to the local player and
  whatever stands in front, all pads and bubbles are left out.
- Special shoes leave a trail, the crown glitters. A tray rests on top of the hat (`HAT_TOP`).
- The pictures `client/art/clothes/<id>.png` are made by `scripts/shot-art.mjs` from the models in `client/world/clothes.js`: run it after changing them.
- Safety copy (`client/keep.js`): Safari erases localStorage after 7 days of use without a visit to the page. The phone therefore gives
  the server a copy of its id, name, color, shells, clothes and rooms, which comes straight back as a cookie that scripts cannot read
  (`HttpOnly`, one year, only sent to `/api/keep`); the server keeps and logs nothing of it. `kept` in localStorage says that storage and copy have met: without it the copy is
  fetched and joined with what is there before anything is written over it: shells add up, id, name and color are those of the copy. It does not help on another phone or after clearing the browser.

## HTTP API (JSON; everything else on HTTP is the client's files)
`GET /api/rooms` → 200 `{max, rooms: [{id, name, locked, players, places, first, place}]}` (`places`: seats; `place`: which of the PLACES it is in now) the first room first, then by `madeAt`; never the codes
`POST /api/rooms` `{name, code: null | '1234', place?}` (one of the PLACES, left out: spring; anything else: 400) → 201 `{id}` · 409 `{error:'max'}`
`POST /api/rooms/<id>/delete` `{code?}` → 200 `{}` · 404 `{error:'room'}` · 403 `{error:'code'}` · 429 `{error:'wait', seconds}` · 409 `{error:'busy'}` somebody
is inside · 403 `{error:'first'}`
`GET /api/keep` → 200 `{data: string | null}` the phone's own cookie · `POST /api/keep` `{data}` (1 to 900 characters A-Z a-z 0-9 _ -) → 200 `{}` with the cookie `keep`
Names are trimmed, 1 to `ROOM_NAME_MAX` (24) characters, without control characters; two rooms may share a name. Anything malformed: 400 `{error:'bad'}`;
a POST must be `application/json`, at most 1 KB, and its `Origin`, if sent, must match `Host` (403 `{error:'origin'}`). Failed writes: 500 `{error:'save'}` and no
room left behind. All answers `Cache-Control: no-store`.
Decided: a folder sync that fails after the files are in place is only logged, never an error (it matters only for a power cut in the same moment, and
some systems cannot do it at all). When `save.json` is good, `save.bak.json` is replaced by the next save whatever its condition: it is always older.

## Protocol (WebSocket `/ws`, JSON text; task SRV)
Client → server
`{t:'join', v, id, name, color, look, room, code, patches}` id: random, kept in localStorage; the same id reconnecting replaces the old socket;
room: a room's id, left out: the first room; code: needed when locked, otherwise ignored; patches: true from pages that understand snapshots which only tell what changed
`{t:'move', x, z, ry, moving, in}` up to 20/s · `{t:'buy', id, in}` · `{t:'drop', in}` (in: the place it is meant for) · `{t:'travel', to}` · `{t:'stay'}` · `{t:'emote', k}` · `{t:'wear', look}` · `{t:'got', n: [n…]}` at most 100 · `{t:'ping', n}`
Server → client
`{t:'welcome', v, you, S, away, room: {id, name, code}, lan}` away: coins earned while nobody played (0 if none); code: null when open;
lan: `http://<address>:<port>` for other phones, or null · `{t:'snap', S, ev}` 12/s, with `patches` `{t:'snap', D, ev}` · `{t:'pong', n}`
`{t:'err', code}` code: 'version' | 'full' | 'bad' | 'room' (no such room) | 'code' (wrong or missing) | 'wait' (with `seconds`). After all but 'bad' the
server closes the socket.
`D` is what changed since the view this socket got last, the welcome's first (`shared/patch.js` makes it and puts it in); `client/net.js` turns it into `S` again, so the rest of
the page knows only whole views. `sim.view()` returns a fresh view every time and nobody changes one: both sides keep the last. A socket too slow for a snapshot gets the changes since the one it has.
A change that does not fit closes the socket; the next welcome brings everything.
The simulation steps at 24 Hz and pauses while nobody is connected.

## `client/world.js` (task 3D)
```
class World {
  constructor(canvas, place = 'spring', layouts) // creates the renderer; throws if WebGL2 is missing; layouts: S.layouts
  setPlace(place, layouts)            // another of the PLACES, or the same in another layout: rebuilds everything drawn, keeps the renderer; then reset()
  setLocal(pid)                       // whom the camera follows
  resize(cssWidth, cssHeight, dpr)
  shadowEvery                         // 1, or n: shadows are drawn anew only every n-th frame
  render(V, dt)                       // V: a view of S, already interpolated, the local player already predicted
  events(list, V)                     // visual effects for simulation events; just before render(V) of the same V
  closeUp                             // null, or {x, y, w, h}: the free part of the screen (its middle and size) to show the local player in, close
  reset()                             // on every welcome: forget effects and smoothing of the previous view
  screenOf(x, y, z) → {x, y, visible} // CSS pixels
}
```
`client/quality.js` decides how fine the picture is (pixels, shadows) by watching how often frames come: slow for 3 s, one step coarser, until it is smooth; back when nothing helps
(a phone that saves power) and, now and then, after a smooth minute. Screens of 106 Hz and more draw every other frame.
Everything placed in the world is drawn by World, including guests' order bubbles, pad labels with the remaining cost, name tags,
coins, carried stacks, emotes. Menus, wallet, buttons, joystick and toasts are DOM (task UI).

## Client shell (task UI)
index.html, style.css, main.js, net.js, rooms.js, input.js, hud.js, audio.js, closet.js, wardrobe.js, keep.js. `tests/fixtures.js` has ready-made views.
- `rooms.js`: the room list of the start screen, making and deleting rooms, and the invitation. An invitation link offers its room first.
- "Melhorias" is orange while some upgrade is affordable, else cream; the first time on a phone, after the first steps, a hint points at it.
- localStorage: `closet` `{shells, owned, look, seen, helped}`, `prizes` (the ids of the prizes won, once more: a page of an older version drops clothes it doesn't know from `closet`; ids are only ever added), `closetSeen` (the wardrobe was opened), `kept` (see Wardrobe), `upgradesSeen` (that hint is over), `id`, `name`, `color`, `guideDone`, `room` `{id, code}` the last room joined, `celebrated` (first room), `celebrated:<room id>` (others), `celebratedPlace:<place>:<room id>`,
  `guideDone:<place>`, `guideNote:<place>:<thing>` (hints told), `beachSeen`, `visitedSummer`; other places than spring are remembered in `closet.helpedIn` (`<place>:<room id>`)
- "Invite" opens `https://wa.me/?text=…`: the only address outside the game, and only when somebody taps it.
