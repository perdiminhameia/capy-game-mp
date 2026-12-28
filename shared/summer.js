// The beach: layout and balance of the second place, in the terms of shared/config.js, which puts it into PLACES. Pure data.
// The sea lies at the back (small z) with a pier into it, the kitchen in the middle, the promenade and the gate in front.
export const SUMMER_ITEMS = {
  coco:      { name: 'Coco',              price: 0 },
  aguaCoco:  { name: 'Água de coco',      price: 8 },
  biscoito:  { name: 'Biscoito',          price: 11 },
  picole:    { name: 'Picolé de coco',    price: 18 },
};

const seats = [[-1.5, 0], [0, -0.5], [1.5, 0]];
export const SUMMER_STATIONS = {
  palm1:   { type: 'source', model: 'palm', item: 'coco', x: -7.2, z: -1.2, solid: { w: 1.2, d: 1.2 }, reach: 1.2, every: 2.4, max: 5 },
  palm2:   { type: 'source', model: 'palm', item: 'coco', x: -7.2, z: 1.8,  solid: { w: 1.2, d: 1.2 }, reach: 1.2, every: 2.4, max: 5, unlock: 'palm2' },
  palm3:   { type: 'source', model: 'palm', item: 'coco', x: -7.2, z: 4.8,  solid: { w: 1.2, d: 1.2 }, reach: 1.2, every: 2.4, max: 5, unlock: 'palm3' },
  // walks along `path` and back, `speed` m/s times PACE; stands still while a player is within `stop`, and hands out only to who stands still. Not solid. Position: S.movers.vendor
  vendor:  { type: 'vendor', model: 'vendor', item: 'biscoito', x: -7.6, z: -3.9, path: [[-7.6, -3.9], [7.6, -3.9]], speed: 1.0, stop: 2.6, reach: 1.4, every: 3.5, max: 6, unlock: 'vendor' },
  opener:  { type: 'machine', model: 'opener', from: 'coco', need: 1, to: 'aguaCoco', time: 1.8, maxIn: 10, maxOut: 8, x: -3.4, z: -0.9, solid: { w: 1.8, d: 1.4 }, reach: 1.2 },
  freezer: { type: 'machine', model: 'freezer', from: 'coco', need: 1, to: 'picole', time: 3.2, maxIn: 10, maxOut: 8, x: -3.4, z: 3.6, solid: { w: 1.8, d: 1.4 }, reach: 1.2, unlock: 'freezer' },
  tideA:   { type: 'pool', model: 'tide', x: -5.6, z: -7.6,  solid: { w: 4.8, d: 3.4 }, reach: 1.3, seats, pile: { x: -3.7, z: -5.1 } },
  tideB:   { type: 'pool', model: 'tide', x: 1.4,  z: -7.6,  solid: { w: 4.8, d: 3.4 }, reach: 1.3, seats, pile: { x: 3.2, z: -5.1 }, unlock: 'tideB' },
  tideC:   { type: 'pool', model: 'tide', x: -2.6, z: -13.9, solid: { w: 4.8, d: 3.4 }, reach: 1.3, seats, pile: { x: -0.8, z: -11.3 }, unlock: 'tideC' },
  // the sea on both sides of the pier (x 4.2 to 7.0): only collision boxes, drawn with the scenery
  seaLeft:  { type: 'sea', x: -2.6, z: -17.6, solid: { w: 13.6, d: 4.0 }, reach: 0 },
  seaRight: { type: 'sea', x: 8.2,  z: -17.6, solid: { w: 2.4,  d: 4.0 }, reach: 0 },
  compost: { type: 'compost', model: 'compost', x: -8.35, z: 11.95, solid: { w: 1.3, d: 1.3 }, reach: 1.2 },
};

export const SUMMER_UNLOCKS = {
  palm2:    { name: 'Coqueiro',             cost: 60,   pad: { x: -7.2, z: 1.8 },  after: [] },
  tideB:    { name: 'Segunda piscina',      cost: 100,  pad: { x: 1.4,  z: -7.6 }, after: ['palm2'] },
  vendor:   { name: 'Vendedor de biscoito', cost: 180,  pad: { x: 6.6,  z: -1.4 }, after: ['tideB'] },
  freezer:  { name: 'Picolé de coco',       cost: 300,  pad: { x: -3.4, z: 3.6 },  after: ['vendor'] },
  palm3:    { name: 'Coqueiro',             cost: 480,  pad: { x: -7.2, z: 4.8 },  after: ['freezer'] },
  arara:    { name: 'Arara caixa',          cost: 560,  pad: { x: 2.6,  z: 9.4 },  after: ['freezer'], helper: 'cashier' },
  tideC:    { name: 'Terceira piscina',     cost: 850,  pad: { x: -2.6, z: -13.9 }, after: ['freezer'] },
  mico:     { name: 'Mico ajudante',        cost: 1250, pad: { x: -2.6, z: 9.4 },  after: ['tideC'], helper: 'picker' },
  caramelo: { name: 'Caramelo garçom',      cost: 1900, pad: { x: 5.0,  z: 9.4 },  after: ['mico'], helper: 'waiter' },
};

// The same six ids and effects as in spring; what they are called and cost may differ.
export const SUMMER_UPGRADES = {
  shoes:    { name: 'Chinelo de dedo',       about: 'Todos andam mais rápido',                 costs: [48, 160, 245, 700, 1800] },
  basket:   { name: 'Sacola de praia',       about: 'Carregue mais 2 itens',                   costs: [58, 200, 300, 880, 2150] },
  soil:     { name: 'Sol e água fresca',     about: 'Tudo cresce mais rápido',                 costs: [86, 220, 440, 1350] },
  machines: { name: 'Cozinha turbinada',     about: 'As máquinas trabalham mais rápido',       costs: [120, 320, 480, 1280] },
  service:  { name: 'Simpatia de praia',     about: 'Gorjetas maiores',                        costs: [100, 270, 390, 1000] },
  helpers:  { name: 'Lanchinho da equipe',   about: 'Ajudantes mais rápidos e mais fortes',    costs: [200, 560, 780, 1650] },
};

export const SUMMER = {
  name: 'Verão', level: 'Médio', about: 'Uma praia com água de coco, biscoito e picolé',
  after: 'spring',                            // the place that must be finished first
  world: { minX: -9, maxX: 9, minZ: -19.2, maxZ: 12.6 }, gate: { x: 0, z: 15.1 }, spawn: { x: -1.5, z: -2.5 },
  stations: SUMMER_STATIONS, unlocks: SUMMER_UNLOCKS, upgrades: SUMMER_UPGRADES,
  menu: ['aguaCoco', 'biscoito', 'picole'],   // what guests order, once its station is open; later ones more often
  first: 'aguaCoco',                          // the first guest's order
  many: { 3: 'freezer', 4: 'caramelo' },      // up to so many of a dish per order, once this is unlocked
  ending: 'castle',                           // the unlock that finishes the place (not built yet)
  guests: ['sloth', 'anteater', 'wolf', 'toucan', 'coati', 'turtle'],
  helpers: { cashier: 'macaw', picker: 'tamarin', waiter: 'dog' },   // what a role looks like
  flies: ['cashier'],                         // roles that go straight, over everything
};
