# The public server: specification and contracts

The same game on the internet, for anybody, many of them children. It is a second way to start the server (`server/public.js`);
the home server (`server/server.js`, `docs/SPEC.md`) behaves exactly as before. What is not said here is as in `docs/SPEC.md`.

## Principles
- **Nobody meets strangers** (unless open rooms are turned on: last section). There is no list of rooms. A room's id is its secret: 16 random characters a-z0-9 (`crypto.randomInt`). Who has
  the invitation link (`<origin>/?room=<id>`) can enter; there are no 4-digit codes. Nothing reveals or hints at ids of others.
- **Nobody types text.** Player names come from `PLAYER_NAMES`, room names from `ROOM_NAMES` (`shared/names.js`); the server refuses others.
- **As little data as possible.** No accounts, analytics or tracking. The only cookie is the phone's own safety copy (`docs/SPEC.md`, Wardrobe): it is sent to `/api/keep` alone, `Secure`, and nothing of it is kept or logged. On disk only rooms (made-up name, progress, times): no player ids, names or network
  addresses, neither in files nor in logs. Addresses are used in memory for the limits, and to count
  how many different phones and addresses played on a day: only the two numbers are written down (`usage.json`).
- Outside the game (`deploy/`): one archive of the rooms a day, kept for 7 days; no access log in the proxy; system logs for a week. The hosting company sees technical data of the
  connections. The privacy page says both.
- There is no first room and no `data/save.json`. The public server refuses to start on a data folder that contains a `save.json` (somebody's home spring).

## Start: `node server/public.js`
Environment: `DATA_DIR` (required, absolute), `PUBLIC_ORIGIN` (required, `https://host`), `CONTACT` (required, e-mail shown on the privacy page), `PORT` (8377),
`HOST` (127.0.0.1), `MAX_ONLINE` (100 players, at most the 200 sockets of the limits), `ADMIN_SHA256` (hex SHA-256 of the admin password; missing: no admin page), `TRAFFIC_LIMIT_GB` (2000),
`OPEN_ROOMS` (`on` or `off`, the default: see Open rooms), `ALERT_URL` (optional: warnings are sent there as a plain-text POST). A missing or invalid value: a message in Portuguese and exit code 1.
SIGTERM saves everything and exits, as at home.

## HTTP
- `GET /healthz` → 200 `ok`.
- `/` is `client/index.html` with `<html lang="pt-BR">` replaced by `<html lang="pt-BR" data-mode="public">`; `/privacidade` is `client/privacidade.html` with every
  `{{CONTACT}}` replaced by the HTML-escaped contact.
- `POST /api/rooms` `{name, place?}` → 201 `{id}` · 400 `{error:'bad'}` · 409 `{error:'max'}` · 429 `{error:'wait', seconds}` · 500 `{error:'save'}`
- `POST /api/rooms/find` `{ids: [1 to 8 ids]}` → 200 `{rooms: [{id, name, players, places, place}]}`: those that exist, in the order asked. For rooms a phone remembers and invitations.
- `/api/keep` as at home, with `Secure` on the cookie.
- `GET /api/rooms` and `/api/rooms/<id>/delete` → 404. Players cannot delete rooms.
- Same checks for POSTs as at home (JSON, 1 KB, Origin). Any request over the limit: 429 `{error:'wait', seconds}`.
- `/v/<hash>/<path>` is the file of `/<path>` (`/v/<hash>/shared/…` for `shared/`), never a page or one of the paths above. The hash covers names and contents of all client and shared files
  at the start (`server/assets.js`), so with the current one phones may keep the file for a year (`immutable`); with any other they get the current file and ask again. The start page uses these addresses
  for everything it loads, sends the modules' own imports there with its import map, and names all modules at once (`modulepreload`). Every module must have exactly one address. The wardrobe's
  pictures still come from `/art/clothes/`, and all unversioned addresses go on working (`no-cache`).
- Every answer has: `Content-Security-Policy` (only own content, no framing; the import map allowed by its hash, computed from the served page), `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: no-referrer`, `Permissions-Policy` without camera, microphone and location.

## WebSocket
- `join` needs `room`; `name` must be in `PLAYER_NAMES`. New error codes: `crowded` (`MAX_ONLINE` players are playing), and `wait` for too many tries. After both the server closes the socket.
- `welcome.you` is not the `id` the phone sent but a hash of it: the others in a room see only the hash, so they cannot take over somebody's seat with it. `code` and `lan` are null.
- A room removed by the owner while people play: they get `{t:'err', code:'room'}` and are disconnected.
  They play on until its folder has moved; what they do in those last moments is not in the copy in `deleted/`.
- Snapshots are compressed (permessage-deflate, level 1, windows of 13 bits, memLevel 7, context kept).

## Rooms on disk and in memory
- `<DATA_DIR>/rooms/<id>/room.json` and `save.json`, `save.bak.json`, built in `making/` and removed into `deleted/`, exactly as careful as at home. Where a room is and its progress in every place
  (`docs/SPEC.md`, Places) are in the same save files; it comes back where it was.
- At most 5000 rooms. Memory holds only a small entry per room (id, name, madeAt, last played, the place it is in, and the jobs and unconfirmed shells of up to 20 people who left, under their hashes); the state is loaded when somebody joins and let go after the last player left **and** it is safely
  saved. A state that cannot be saved stays in memory and is tried again. A join while a room is being let go, two joins at once, a socket closing while its room loads: never two states of one room, never lost progress.
- A room whose files cannot be read or are damaged beyond its backup: refuse joins (`err room`), log, touch nothing; it never stops the server or other rooms.
  Only when the folder `rooms/` itself cannot be read the server does not start: every phone would hear that its room is gone, and forget it.
- Nobody played for 30 days: the room is removed (moved to `deleted/`). A room in which nobody ever played: after 1 day. Never a room with players, never one whose times cannot be read.
  The times (and the place) come from `save.json` and `save.bak.json`, the newest counts, and are read again right before a room is moved. When one of the files is there but
  unusable, the room stays. After a day or more without play, the save that says "played now" (`playedAt`) is on disk before the first `welcome`, unless that takes over 2 s or fails.
  Checked at the start and every hour. What is in `deleted/` for 7 days is erased.

## Limits (all in memory; every number in one table in `server/limits.js`)
- Address: the socket's; only when the socket comes from loopback (our proxy) the **last** entry of `X-Forwarded-For`. IPv6 counts by /64. People in one restaurant share an address, so limits
  per address are generous and a limit reached by one address never affects another.
- Per address: 40 open sockets; 20 new rooms per hour and 60 per day; HTTP 1500 at once, refilled 40/s; joins 60 at once, refilled 1/s. All addresses together: 300 new rooms per hour.
- Sockets: 200 open in total; one that has not joined after 10 s is closed; more than 60 messages/s (120 at once) are dropped, after 600 dropped the socket is closed; ping and pong frames count too.
  One that does not read is cut off: more than 256 KB waiting to be sent, or 1000 messages from it while there was always something waiting (small answers take
  far more memory than their bytes). A socket we close is cut off after 2 s if it does not answer.
- The tables of addresses are bounded and forget the ones not seen for a day.

## Admin
`server/admin.js`: `createAdmin({ sha256, game, usage, now, mono })` → `{ handle(req, res, { address }) → Promise<boolean> }` (true: answered). It owns every path that is `/admin` or starts with `/admin/`.
- HTTP Basic authentication, any user name, password checked by SHA-256 with a constant-time comparison. After 10 wrong passwords from one address in 10 minutes: 429 there for 10 minutes. No password header is not a wrong one.
- `GET /admin` the page (`server/admin.html` + inline script allowed by CSP hash, or `/admin/admin.js`), Portuguese, works on a phone, refreshes every 5 s.
- `GET /admin/api/status` → `{game: game.status(), usage: usage.read(), rooms: game.list()}`
- `POST /admin/api/remove` `{ref}` → `game.remove(ref)`: 200 `{}` · 404 `{error:'room'}` · 500 `{error:'save'}`. JSON only, `Origin` must match `Host` and must be present.
- `game` (made by the server core): `status()` → `{players, maxPlayers, rooms, maxRooms, activeRooms, sockets, startedAt}`; `list()` → `[{ref, name, players, place, madeAt, lastPlayedAt|null}]` (`place`: where the room is now), rooms with players first,
  then the most recently played; `remove(ref)` → Promise of `{}` or `{error}`. `ref` is a short hash of the id, never the id: the owner cannot enter families' rooms with it.
- `server/usage.js`: `createUsage({ dataDir, trafficLimitGB, game, alert, now, mono, fsp, readText })` → `{ read(), came(phone, address), close() }`; samples every 10 s.
  `read()` → `{cpu: 0..1 of one core used by this process (last minute), memory: {process, used, total} bytes, disk: {used, total} bytes, traffic: {month:'2027-01', bytes, limit}, warnings: [Portuguese text], history: [{at, players, cpu}] one per 5 min, 24 h, today: '2027-01-10', days: [{day, phones, addresses}] 60 days}`.
  `came(phone, address)`: somebody got into a room. Different ones are told apart by hashes in memory, with a random key that is forgotten at the end of the São Paulo day or of the server
  (after a restart the same phone counts once more). Who plays on past midnight counts on the day he came in.
  Traffic: bytes received and sent of all interfaces but `lo` in `/proc/net/dev`, summed over the calendar month (America/Sao_Paulo), kept in `<dataDir>/usage.json` (a damaged file: start again from zero, log it) and surviving restarts and counter resets.
  Warnings at 70 %: players, processor (for 5 minutes), memory, disk, traffic, rooms. `alert(text)` is called once when a warning begins, again at the earliest 6 h later. Failures here never disturb the game.

## Client (`data-mode="public"`)
`client/public-rooms.js` exports `PublicRooms` with the methods `main.js` uses of `Rooms`. `main.js` picks one by `document.documentElement.dataset.mode`. At home nothing changes.
- Name: a made-up name with a button for another one, kept in localStorage; no text field anywhere. The rooms' names likewise.
- Start screen: an invitation (`?room=`) first; else "continue" in the last room; else begin a new one: from opening the page to playing it takes one tap. Rooms this phone was in are remembered
  (localStorage `myRooms`, newest first, at most 8, ids, names and places) and can be taken off this phone's list; that deletes nothing.
- `crowded`, `wait`, `full`, `room` are friendly sentences and lead back to the start screen. A room that no longer exists leaves the list.
- Privacy page `client/privacidade.html` linked from the start screen: for parents, short and true to "As little data as possible"; how to report a problem (`{{CONTACT}}`).

## Open rooms (`OPEN_ROOMS=on`; off by default)
Off, nothing below exists: no list, no owners on disk, the pages as before. On, **a room is locked unless who made it opens it**; this is the one exception to "nobody meets strangers".
- `POST /api/rooms` also takes `id`, the phone's secret player id. `room.json` keeps `owner`: a random salt and SHA-256 of salt and id. It recognises who made the room and tells nothing
  to who reads it. A room without it (made earlier) can never be opened. The id is in the phone's safety copy, so ownership comes back with it.
- `GET /api/rooms/open` → `{rooms: [{key, name, players, places, place}]}`: open rooms with somebody inside, full ones last, at most 50. `key` is random, new at every opening, only in memory.
- `join` has either `room` (an id: a member) or `open` (a key: a **visitor**) with `known`, up to 8 ids of rooms the phone remembers. A visitor never gets the room's id: `welcome.room.id` is then `v` and a hash. `welcome.room` also has `open`, `owner`, `visitor`.
  Whoever made the room, knows its id (`known`) or is inside as a member, is a member with a key too.
- Accepted: a person who is a visitor first and a member later has two ids for one room, so the ending may be celebrated twice, or its hat missed. Turning open rooms off again leaves `owner` in
  `room.json` until the room is gone.
- `{t:'open', on}` from who made the room opens or locks it; from others: `err bad`. All inside hear `{t:'room', open}`. Locking throws the key away and sends all visitors
  away at the same moment (`err locked`, socket closed); members stay. A key that is unknown, or whose room is empty or being removed: `err locked`.
- An open room everybody has left locks itself after 60 s (so that a lost connection does not lock it) and after a restart. Meanwhile it is not listed and takes no visitors.
- Who made the room gets into a full one: the visitor who came last has to go (`err full`).
- `client/privacidade.html`: parts between `<!--open-->` or `<!--closed-->` and `<!--/-->` are only shown with, or without, open rooms.
