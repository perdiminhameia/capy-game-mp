# Autumn: contract for building it

Level 3, `autumn`, "Outono", "Difícil". A farm kitchen in the late afternoon: pick, build, bake, share. Cozy: warm low light, lanterns, steam, soft sounds.
Everything in `docs/SPEC.md` holds; this says what is new. When autumn is finished the rules move into SPEC.md. Player texts: Brazilian Portuguese, short and warm, no real brands.
Never harder by speed. Nothing burns, spoils or is lost. Everything works for one person alone.

## Stages
- **Taste** (done, commit f8fe304, played and liked by the person): place, travel, juice, pinhão, muçarela, marguerita; unlocks up to `cutia`, and the capybara oven as savings box.
- **Rest** (now, see "The rest"): banana, calabresa, giant pizza with cart, burrinho, second bench, more seats, layouts, ending, hat.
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
| id | model | type | centre x, z in layout 0 | solid w, d | gives / makes |
|---|---|---|---|---|---|
| `vine1`, `vine2` | `vine` | source | -2.1, -7 · 1.4, -7 | 1.8, 1.2 | `uva` |
| `press` | `press` | machine | -2.1, -3.2 | 1.8, 1.4 | 2 `uva` → `sucoUva` |
| `araucaria1`, `araucaria2` | `araucaria` | source | 6.8, -8 · 6.8, -11 | 1.4, 1.4 | `pinhao` |
| `pot` | `pot` | machine | 2.8, -10.8 | 1.8, 1.4 | 1 `pinhao` → `pinhaoQuente` |
| `dough` | `dough` | source, `part: true` | -6.6, -10.3 | 2.0, 1.4 | `massa` |
| `dairy`, `dairy2` | `dairy` | source, `part: true` | -6.3, -14.3 · -6.6, 7.6 | 2.4, 1.8 | `mussarela` |
| `tomatoes`, `onions` | `bed` | source, `part: true` | -1.5, -14.1 · 8.3, 7.5 | 2.2, 1.4 | `tomate`, `cebola` |
| `bananas` | `bananaTree` | source, `part: true` | 8.8, 11.3 | 1.4, 1.4 | `banana` |
| `smokehouse` | `smokehouse` | source, `part: true` | 8.3, 0.6 | 2.0, 1.8 | `calabresa` |
| `benchA`, `benchB` | `bench` | bench | -6.6, -6.5 · 3.3, 7.2 | 2.2, 1.4 | builds pizzas |
| `tubA`, `tubB`, `tubC` | `tub` | pool | 2, 4 · 7.3, 4 · -2.3, -10.6 | 3.8, 3.0 | 3 seats, `menu: ['sucoUva', 'pinhaoQuente']` |
| `tableA`, `tableB`, `tableC` | `table` | pool, `group: true` | -6.6, 4 · 7.4, -16.5 · 2.8, -15.5 | 3.6, 2.6 | 3 seats, `menu`: the pizzas |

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

## The rest
Measured after the taste: 70 of 120 draw calls, 67k of 150k triangles. The whole farm may take at most 110 calls and 130k triangles.
First real player: 587 s on the farm, 522 coins earned, vine2, tubB and pinhao opened, no pizza yet. People are two to three times slower than practice players, and pizza is the star:
`pinhao` costs about 100 and `pizza` about 200, so that a practice player has it by 3:30 and a slow person by about 7 minutes.

### New things
| unlock, in this order after `cutia` | brings |
|---|---|
| `festa` Mesa da pizza gigante | station `festa` (type `feast`, model `longTable`, 6 seats) and its cart |
| `gamba` Gambá garçom | waiter |
| `benchB` Segunda bancada | second bench, so two people build at once |
| `banana` Banana com canela | `bananas` (source, `part`, model `bananaTree`, 1.4 x 1.4) |
| `tubC` Mais uma tina | seats |
| `burrinho` Burrinho do carrinho | helper `puller` |
| `calabresa` Pizza calabresa | `smokehouse` (source of `calabresa`, `part`, 2.0 x 1.8) and `onions` (source of `cebola`, `part`, model `bed`, 2.2 x 1.4) |
| `tableC` Mais uma mesa | seats |
| `gamba2` Gambá garçonete | waiter |
| `cutia2` Cutia ajudante | picker |
| `dairy2` Mais uma vaquinha | second dairy |
| `luzes` Varal de luzinhas | pad (-0.9, 1.5); lanterns over the whole farm, and every tip a little larger (`tips: 0.15` of the price, added like the shade's) |
| `forno` Forno-capivara | the ending; `fills` names all 21 others, 22 pieces |
Items: `banana` Banana, `calabresa` Calabresa, `cebola` Cebola 0; `cruaBanana`/`pizzaBanana` Pizza de banana com canela (parts massa, mussarela, banana), `cruaCalabresa`/`pizzaCalabresa` Pizza calabresa (massa, mussarela, calabresa, cebola). Harder pays more.
`pizzaGigante` Pizza gigante: ordered only at `festa`, never carried.

### The giant pizza (`S.feasts[id]`, only in places with a `feast`)
`{ st, need: {part: n}, has: {part: n}, x, p, left }`. The cart rolls on the line z = 0; `x` is where it is. Stops: start x = -1, oven x = -6.6, table x = 5.6. Not solid; it never pushes anybody.
- `away`: nobody at the table; after `pause` (about 80 s / PACE; the first time 5 s after the unlock) it becomes `order`.
- `order`: event `bell {id}` (loud, the same everywhere, like the truck's horn: the only loud sound of autumn). Six guests come and sit; the first has `want` {item: 'pizzaGigante', qty: 1, got: 0}, all have `group`.
  `need`: of every part whose source is open 2, or 3 while fewer than four kinds are open (one quarter for each flavour there is). Whoever stands within 1.6 m of the cart gives the parts it still needs, in any order, everybody together (event `put`, a useful job).
- `toOven`: everything is there. The cart rolls while somebody who plays is within 2.2 m of it, walking or standing, with anything in the hands: 1.1 m/s times PACE, twice as fast with two or more. Alone it stands still and waits. There is no exact spot.
- `bake`: at the oven by itself, about 6 s / PACE, then event `made`. The ordinary oven goes on as ever.
- `toTable`: rolls the same way.
- `eat`: event `feast {id, amount}`; the coins with a tip by mood go to the table's pile; all six are happy, leave, and it is `away` again. Worth `pays` times the prices of its four quarters: the pizzas that can be ordered, over again while there are fewer than four.
It waits for ever, never spoils, holds up nobody: other guests, benches and the oven go on. The helper `burrinho` counts as one who walks beside it, only in `toOven` and `toTable`, and rests after each arrival (Zz). Helpers never bring parts.
Worth it: for one player alone, doing the giant pizzas brings 10 to 20 % more than leaving them, for two it brings more coins than for one (13 % of a larger income).
`handsStuck` knows the cart. In saves: `feasts` like benches (state, `has`, `x`); the guests of an order in progress come again after loading. Pictures: the round board on the cart fills quarter by quarter; above it a board
with every part it needs, how many are missing, ticks; an arrow along the lane while it wants to roll, and a hint 'Andem ao lado do carrinho!'.

### Arrangements
`LAYOUTS.autumn` has ten back gardens and eleven fronts (110 combinations in `shared/autumn-layouts.js`); both entries numbered 0 are as in `shared/autumn.js`. The gate, start, `oven`, `festa`, cart lane, `forno`, compost and helper pads are fixed. New back parts keep solids and coins at z < -4; new front parts at z > 1.5. The original press and smokehouse sit just outside their respective parts but still work with every opposite part. Both halves have tubs and tables. The lights pad moves with the front; other movable pads stay on their stations.
`tests/autumn-layouts.test.js` checks all combinations: at least 1 m between solids, counters out of reach of each other, free marks, pads and coins, a wide gate approach, no boards hidden by tall things, and every seat, pad and counter reachable. The dough–dairy–tomatoes–bench–oven trip and the late ingredients' distance to a bench are at most 30 % longer than in `0.0`. Each new entry differs from every other entry in its part by more than 3 m at four or more stations.
`scripts/arrange.mjs` searches for parts with a seed and checks solo practice times. Each part on its own and fifteen mixed combinations must reach `forno` within 12 % of `0.0`; all 110, three seeds each, lay between -9 and +7 % when they were chosen.
New rooms draw both layouts at creation. Rooms from before draw them when they first arrive at the farm (`LATE_LAYOUTS`, docs/SPEC.md); one that has progress there and no layout stays `0.0`. The beach's rule for old rooms stays as it is.

### The ending and the hat
When `forno` is finished: evening comes in 3 s and stays about 20 s, the lanterns and windows shine, the capybara oven's mouth glows and opens, a pizza as large as the long table appears there, all guests cheer, heart-shaped smoke, fireflies, a short happy accordion tune
(own melody, made with the audio code there is). For the first 8 s the camera looks at the capybara oven, walking brings it back. No fireworks: that is the beach. Afterwards the lanterns stay lit and play goes on.
Hat `pizza`, "Chapéu de pizza": a little pizza worn tilted, with melting cheese; `prize: true`, `AUTUMN.prize = 'pizza'`; its picture by scripts/shot-art.mjs. The capybara oven's face: a flatter, broader capybara muzzle, so nobody takes it for a pig.

### Goals of the whole farm (practice players; tests/autumn-balance.test.js)
Alone about 46 min (42 to 51), two at least 25 % sooner (now about 29 min); the last wait, for `forno`, about 6 min alone; something new about every two minutes, no wait over 175 s before the last; every new dish raises income by 12 % or more;
helpers alone earn less than 45 % of what they and one player earn; saving early costs at most 10 min.
