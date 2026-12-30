# Autumn: contract for building it

Level 3, `autumn`, "Outono", "Difícil". A farm kitchen in the late afternoon: pick, build, bake, share. Cozy: warm low light, lanterns, steam, soft sounds.
Everything in `docs/SPEC.md` holds; this says what is new. When autumn is finished the rules move into SPEC.md. Player texts: Brazilian Portuguese, short and warm, no real brands.
Never harder by speed. Nothing burns, spoils or is lost. Everything works for one person alone.

## Stages
- **Taste** (now): place, travel, juice, pinhão, muçarela, marguerita; unlocks up to `cutia`, and the capybara oven as savings box.
- **Rest** (later): banana, calabresa, giant pizza with cart, burrinho, second bench, more seats, layouts, ending, hat.
Data of the rest is not added before it works.

## Drawing budget (hard)
Measured on the full beach: 100 draw calls, 145k triangles, shadows included. Limits: 120 calls, 150k. Autumn has more things, so its models are lighter than the beach's:
guest at most 1100 triangles, helper 1200, good 160 (pizza 220), counter 900, tree 700, tub or table 500, oven 1100. Use `Builder.details()` so that small parts cast no shadow. Goods never cast one.
One batch per model; no new materials, lights or textures; nothing allocated per frame.

## Place
World x -9.5..9.5, z -19.4..13 (about 35 % more than spring). Gate (0, 15.5). z grows towards the camera, which looks from the south at 52 degrees: tall things hide what is behind them (smaller z).
Fixed in every room:
| what | id, model | centre x, z | solid w, d |
|---|---|---|---|
| wood oven | `oven`, `oven` | -6.6, -2.5 | 2.4, 1.8 |
| long table under the vines (rest) | `festa`, `longTable` | 5.6, -2.6 | 5.6, 1.8 |
| the cart's lane (rest): the line z = 0 from x = -6.6 to 5.6 | | keep every solid 1.5 m away from it from the start | |
| capybara oven, the ending | `forno`, `forno` | -3.2, 8.6 | 2.4, 2.2 (pad in front: -3.2, 11.0) |
| compost | `compost`, `compost` | -8.85, 12.35 | 1.3, 1.3 |
| helper pads | | `gralha` 0.8, 10 · `cutia` -6.2, 10 · `gamba` 3.4, 10 · `burrinho` 6.2, 10 | |

Movable later (now: one good arrangement):
| id | model | type | solid w, d | gives / makes |
|---|---|---|---|---|
| `vine1`, `vine2` | `vine` | source | 1.8, 1.2 | `uva` |
| `press` | `press` | machine | 1.8, 1.4 | 2 `uva` → `sucoUva` |
| `araucaria1`, `araucaria2` | `araucaria` | source | 1.4, 1.4 | `pinhao` |
| `pot` | `pot` | machine | 1.8, 1.4 | 1 `pinhao` → `pinhaoQuente` |
| `dough` | `dough` | source, `part: true` | 2.0, 1.4 | `massa` |
| `dairy` | `dairy` | source, `part: true` | 2.4, 1.8 | `mussarela` |
| `tomatoes` | `bed` | source, `part: true` | 2.2, 1.4 | `tomate` |
| `benchA` (rest: `benchB`) | `bench` | bench | 2.2, 1.4 | builds pizzas |
| `tubA`, `tubB` (rest: `tubC`) | `tub` | pool | 3.8, 3.0 | 3 seats, `menu: ['sucoUva', 'pinhaoQuente']` |
| `tableA`, `tableB` (rest: `tableC`) | `table` | pool, `group: true` | 3.6, 2.6 | 3 seats, `menu`: the pizzas |

Reach is 1.2 for counters (sources, machines, bench, oven) as at the beach: 1.0 looked like touching a counter that does not answer. 1.3 for tubs and tables. As at the beach (tests/places-layouts.test.js): 1 m or more between solids, counters out of reach of each other
(gap at least the sum of both reaches, unless they give the same item), beside a wall either 1 m or nothing, coins and pads and the start free, nothing to read right behind a tree.

## Items (`AUTUMN_ITEMS`)
`uva` Uva 0 · `sucoUva` Suco de uva 9 · `pinhao` Pinhão 0 · `pinhaoQuente` Pinhão quentinho 26 · `massa` Massa 0 · `mussarela` Queijo 0 · `tomate` Tomate 0 ·
`cruaMucarela` Pizza de muçarela para assar 0 · `cruaMarguerita` Pizza marguerita para assar 0 · `pizzaMucarela` Pizza de muçarela 88 · `pizzaMarguerita` Pizza marguerita 160.
Rest: `banana`, `calabresa`, `cebola`, and `crua…`/`pizza…` for `Banana` and `Calabresa`.
The place has `recipes`: `{ pizzaMucarela: { raw: 'cruaMucarela', parts: ['massa', 'mussarela'] }, pizzaMarguerita: { raw: 'cruaMarguerita', parts: ['massa', 'mussarela', 'tomate'] } }`.
Basil and cinnamon come by themselves.

## Unlocks of the taste, in this order
`vine2` · `tubB` · `pinhao` (araucaria1, pot) · `pizza` (dough, dairy, benchA, oven, tableA) · `gralha` cashier · `araucaria2` · `tableB` · `tomate` (tomatoes) · `cutia` picker · `forno` (ending, savings box with `fills`, visible after `vine2`).
Guests: `sheep owl deer squirrel porcupine guineafowl`. Helpers: cashier `gralha` (flies), picker `cutia`, waiter `gamba`, later puller `burrinho`. `fetches: ['uva', 'pinhao']`: building and baking stay the players' work.

## Rules that are new
- **Parts** (`part: true` on a source): a player takes at most `Math.floor(capacity / 4)` of that item into the hands (1 at first), so one round of the garden brings one whole pizza instead of four doughs. Everything else as ever.
- **Bench** `S.benches[id] = { for: pizza | null, has: [part…], out: raw | null }`. `for`: the pizza the oldest waiting table wants that nobody is making yet: counted against it are finished and raw pizzas of that kind
  in hands, in the oven and on benches. Once chosen it stays until the pizza is built. While `for` is null, the bench still takes the parts that all recipes in `menu` share. It takes each part once, in any order, from who stands beside it,
  and nothing it does not need. With all parts the raw pizza is there at once (`out`, event `made`); until somebody takes it the bench takes no more parts. Who brought the last part has a free hand and gets it by standing there.
- **Oven** `S.ovens[id] = { in: [raw…], out: [pizza…], p }`, `maxIn` 4, `maxOut` 4, `time` 5: bakes the first of `in`, one after the other, any kind. Nothing burns; it waits while `out` is full. Event `made`.
- **Groups**: at a pool with `group: true` 2 or 3 guests come together to a table that is wholly free, and order **one** pizza (`qty` 1). All have `group`: the id of the first, who alone has `want` and is `wait`; the others sit in state `sit` with `want` null.
  When it is served all are `happy` together and leave together; coins, tip and mood are those of the first, who keeps the pizza as `ate`. The order comes when all have sat down.
- A pool's `menu` says what its guests order (missing: the place's `menu`). New guests choose by chance among all free tub seats and all free tables that have something to order.
- The waiter also takes baked pizzas from the oven to tables. `handsStuck` knows benches and ovens.

## What the client shows
- Above a table one big bubble with the finished pizza, larger than those at tubs, no ingredients.
- Above the bench a board with the pizza that is being built and its parts: missing ones faded, those that are there bright with a small tick. With `for` null: the shared parts only.
- Sources of parts are recognised by their goods. The oven shows its glow, what waits and what is ready with a number.
- One short hint the first time something new appears.

## Files
`shared/autumn.js` data · `client/world/autumn-creatures.js` · `autumn-goods.js` · `autumn-counters.js` (press, pot, dough, dairy, bed, bench, oven) · `autumn-stations.js` (vine, araucaria, tub, table, capybara oven) · `autumn-paint.js` (pictures for the atlas) · `autumn.js` (scenery) · `autumn-life.js` (what moves and glows).
Exports, in the shape of the beach's: `AUTUMN_CREATURES`, `AUTUMN_TOP`, `AUTUMN_GOODS`, `AUTUMN_COUNTERS` and `AUTUMN_MODELS` (each `{ model: [make, rigged] }`), `COUNTER_SLOTS` and `AUTUMN_SLOTS` (per source model where its goods lie, `[[x, y, z]…]`), `AUTUMN_PAINT`, `class Autumn`, `class AutumnLife`, `forno(from, to, base)` like `castle`.
