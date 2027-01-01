# Capybara Springs

A cosy 3D co-op browser game for two phones (Safari/Chrome, portrait) on the same Wi-Fi: one shared hot spring, run by
capybaras. The rules, state, protocol and module contracts are in `docs/SPEC.md`, those of the public server in `docs/PUBLIC.md`: read them first and keep them true.

## Commands
- Start: `./scripts/start.sh` (port 8377, or `PORT=…`); saves in `data/` (git-ignored)
- Tests: `timeout 400 .runtime/node --test tests/` (expected: 794 tests, 0 skipped, about 2 minutes, more on a busy computer)
- Balance: `.runtime/node scripts/balance.mjs [1|2] [seed] [--no-upgrades]` plays a whole game with practice players (`--place summer`: the beach, `--place autumn`: the farm)
- Public server: `deploy/update.sh <ssh target>` puts the committed version online; `scripts/load.mjs` simulates players
- Screenshots to look at: `scripts/shot-ui.mjs`, `scripts/shot-world.mjs`; art, also the wardrobe's pictures: `scripts/shot-art.mjs` (all write to `tests/out/` or `client/`)
- `.runtime/` (git-ignored) holds Node, esbuild and Playwright with WebKit and Chromium. Without it, plain Node runs the
  game and the tests that need no browser.

## Structure
- `shared/`: `config.js` layout and balance of the spring and the list of `PLACES`, `summer.js` the beach, `autumn.js` the farm (rules in `docs/AUTUMN.md`), `*-layouts.js` how they may stand, `wardrobe.js` clothes and what they cost, `move.js` walking and collisions, `patch.js` what changed between two views, `sim.js` the simulation (server only)
- `server/`: `app.js` HTTP files, the rooms API and WebSocket; `rooms.js` the list of rooms, making, deleting and codes; `room.js` one
  room: its loop, players and saving; `files.js` patient reads and folder syncs; `server.js` the command line entry
- The public server (`docs/PUBLIC.md`): `server/public.js` start, pages, API and socket rules; `public-rooms.js` a room's life cycle; `limits.js`; `assets.js` addresses that phones may keep; `admin.js`,
  `admin.html`, `admin-page.js`, `usage.js` the owner's page; `client/public-rooms.js` its start screen; `deploy/` its server: `setup.sh`, `update.sh`, backups
- `client/`: `main.js` ties it together; `net.js` connection; `interp.js` playback of snapshots on the simulation's
  clock, 150 ms in the past; `predict.js` the local player; `quality.js` how finely this phone can draw; `rooms.js` the start screen's rooms and invitations; `hud.js`, `input.js`, `audio.js`, `icons.js`; `closet.js` this person's shells and clothes, `wardrobe.js` their screen, `keep.js` the safety copy; `world.js` and
  `world/` the 3D garden

## Rules
- **Language: everything a player reads is Brazilian Portuguese**, now and in every future change: screens, hints, errors, item names,
  screen-reader labels, WhatsApp messages, terminal messages and the README. Short, warm, everyday words a child understands.
  Names are not translated: "Capybara Springs", "Spring" (a place in the game), and what people name themselves and their rooms.
  Code, comments, tests and `docs/` stay English. `tests/language.test.js` catches English texts: extend its word list and
  files when new kinds of texts appear, never weaken it.
- Plain ES modules, no build step, no packages, no external requests at runtime. Pages come over plain http, so
  secure-context browser APIs are unavailable.
- The server decides everything; coins are whole numbers and are never created or lost. Old saves must keep loading.
- Saving (`server/room.js`, `server/rooms.js`) is the sensitive part: never leave a moment without a valid `save.json`, never overwrite an
  unreadable save, log every failure. Changes need tests that fail without them and an independent review.
- What is shown at one moment belongs together: events reach `World.events` with the state that includes them.
- Drawing stays within about 120 draw calls and 150k triangles (`world.stats()`, two players in orange), without per-frame allocations. Four players in
  the heaviest clothes add at most 12k.
- Clothes and shells never change how the game plays, are never sold for money and never drawn by luck.
- After balance changes: one practice player finishes in 22-32 minutes, no purchase gap over 150 s, two players finish
  30 to 40 % sooner, upgrades pay off, and late in the game (upgrades at 2 or more) the helpers alone
  earn less than half of what they and one busy player earn.
  Those are spring's numbers; the beach's stand in docs/SPEC.md (Places) and in `tests/places-balance.test.js`, the farm's in docs/AUTUMN.md and `tests/autumn-balance.test.js`.
- Look at screenshots after every visual change.
- `data/` is somebody's real progress: don't change or delete it. Tests and trial servers use their own folder and port.
- Give every test command a time limit, and stop only processes you started, by pid, after checking their folder.
