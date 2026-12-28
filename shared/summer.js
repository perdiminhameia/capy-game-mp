// The beach: layout and balance of the second place, in the terms of shared/config.js, which puts it into PLACES. Pure data.
// The sea lies at the back (small z) with a pier into it, the kitchen in the middle, the promenade and the gate in front.
export const SUMMER_ITEMS = {
  coco:      { name: 'Coco',              price: 0 },
  aguaCoco:  { name: 'Água de coco',      price: 8 },
  biscoito:  { name: 'Biscoito',          price: 11 },
  picole:    { name: 'Picolé de coco',    price: 18 },
  tigela:    { name: 'Tigela de açaí',    price: 0 },
  acai:      { name: 'Açaí com banana',   price: 32 },
  queijo:    { name: 'Queijo',            price: 0 },
  espetinho: { name: 'Espetinho de queijo', price: 0 },
  queijoCoalho: { name: 'Queijo coalho',  price: 88 },
  camaraoCru: { name: 'Camarão fresco',   price: 0 },
  empanado:  { name: 'Camarão empanado',  price: 0 },
  camarao:   { name: 'Camarão',           price: 135 },
};

const seats = [[-1.5, 0], [0, -0.5], [1.5, 0]], chairs = [[-1.4, 0.1], [0, 0.1], [1.4, 0.1]];
const kitchen = { type: 'machine', solid: { w: 1.8, d: 1.4 }, reach: 1.2, need: 1, maxIn: 10, maxOut: 8 };
export const SUMMER_STATIONS = {
  palm1:   { type: 'source', model: 'palm', item: 'coco', x: -7.2, z: -1.2, solid: { w: 1.2, d: 1.2 }, reach: 1.2, every: 2.4, max: 5 },
  palm2:   { type: 'source', model: 'palm', item: 'coco', x: -7.2, z: 1.8,  solid: { w: 1.2, d: 1.2 }, reach: 1.2, every: 2.4, max: 5, unlock: 'palm2' },
  palm3:   { type: 'source', model: 'palm', item: 'coco', x: -7.2, z: 4.8,  solid: { w: 1.2, d: 1.2 }, reach: 1.2, every: 2.4, max: 5, unlock: 'palm3' },
  // walks along `path` and back, `speed` m/s times PACE; stands still while a player is within `stop`. Not solid. Position: S.movers.vendor
  vendor:  { type: 'vendor', model: 'vendor', item: 'biscoito', x: -7.6, z: -3.9, path: [[-7.6, -3.9], [7.6, -3.9]], speed: 1.0, stop: 2.6, reach: 1.4, every: 3.5, max: 6, unlock: 'vendor' },
  // The kitchen stands in columns with room to walk between what people can reach from each.
  opener:  { ...kitchen, model: 'opener',  from: 'coco',      to: 'aguaCoco',     time: 1.8, x: -2.6, z: -0.9 },
  freezer: { ...kitchen, model: 'freezer', from: 'coco',      to: 'picole',       time: 3.2, x: -2.6, z: 3.6, unlock: 'freezer' },
  acaiBar: { type: 'source', model: 'acaiBar', item: 'tigela', x: 2.3, z: 5.4, solid: { w: 2.2, d: 1.6 }, reach: 1.2, every: 3.2, max: 6, unlock: 'acai' },
  toppings: { ...kitchen, model: 'toppings', from: 'tigela',  to: 'acai',         time: 2.4, x: 2.3, z: 0.9, unlock: 'acai' },
  // stands on the promenade while it has something to sell, beyond the walkable area: one takes things over the low fence. Its place: S.movers.truck.
  // Comes from x `from`, `speed` m/s, and waits there `pause` s when it is empty, both times PACE
  truck:   { type: 'truck', model: 'truck', item: 'queijo', x: 6.2, z: 14.4, solid: { w: 4.0, d: 2.0 }, reach: 1.5, from: 17, speed: 4, load: 10, pause: 12, unlock: 'truck' },
  skewer:  { ...kitchen, model: 'skewer',  from: 'queijo',    to: 'espetinho',    time: 1.6, x: 6.8, z: 8.2, unlock: 'truck' },
  grill:   { ...kitchen, model: 'grill',   from: 'espetinho', to: 'queijoCoalho', time: 3.4, x: 6.8, z: 3.7, unlock: 'truck' },
  // at the head of the pier, in the water: fills by itself, `boost` times as fast while a player who plays stands beside it
  net:     { type: 'net', model: 'net', item: 'camaraoCru', x: 5.6, z: -19.9, solid: { w: 2.0, d: 1.0 }, reach: 1.4, every: 7, boost: 4, max: 8, unlock: 'net' },
  breading: { ...kitchen, model: 'breading', from: 'camaraoCru', to: 'empanado',  time: 1.8, x: 2.7, z: -13.5, unlock: 'net' },
  fryer:   { ...kitchen, model: 'fryer',   from: 'empanado',  to: 'camarao',      time: 3.0, x: 6.8, z: -0.7, unlock: 'net' },
  tideA:   { type: 'pool', model: 'tide', x: -5.6, z: -7.6,  solid: { w: 4.8, d: 3.4 }, reach: 1.3, seats, pile: { x: -3.7, z: -5.1 } },
  tideB:   { type: 'pool', model: 'tide', x: 1.4,  z: -7.6,  solid: { w: 4.8, d: 3.4 }, reach: 1.3, seats, pile: { x: 3.2, z: -5.1 }, unlock: 'tideB' },
  tideC:   { type: 'pool', model: 'tide', x: -2.6, z: -12.9, solid: { w: 4.8, d: 3.4 }, reach: 1.3, seats, pile: { x: -0.8, z: -10.2 }, unlock: 'tideC' },
  // beach chairs under a parasol that has to follow the sun (SHADE). `shade`: people push it from behind the chairs, on the side of the sea;
  // `tip`: what guests in the shade add to their tip, as part of the price
  chairsA: { type: 'pool', model: 'chairs', x: 6.8, z: -7.4,  solid: { w: 4.0, d: 2.2 }, reach: 1.3, seats: chairs, pile: { x: 5.6, z: -5.3 }, shade: true, tip: 1.2, unlock: 'chairsA' },
  chairsB: { type: 'pool', model: 'chairs', x: 6.8, z: -12.0, solid: { w: 4.0, d: 2.2 }, reach: 1.3, seats: chairs, pile: { x: 7.8, z: -10.0 }, shade: true, tip: 2.8, unlock: 'chairsB' },
  // there from the start as a heap of sand that grows with what is paid; its pad lies in front of it
  castle:  { type: 'decor', model: 'castle', x: -3.0, z: 8.2, solid: { w: 2.2, d: 2.2 }, reach: 0 },
  // the sea on both sides of the pier (x 4.2 to 7.0): only collision boxes, drawn with the scenery
  seaLeft:  { type: 'sea', x: -2.6, z: -17.6, solid: { w: 13.6, d: 4.0 }, reach: 0 },
  seaRight: { type: 'sea', x: 8.2,  z: -17.6, solid: { w: 2.4,  d: 4.0 }, reach: 0 },
  compost: { type: 'compost', model: 'compost', x: -8.35, z: 11.95, solid: { w: 1.3, d: 1.3 }, reach: 1.2 },
};

// The mark on the sand, `back` behind the chairs, moves slowly to and fro; the parasol shades the chairs while it stands within `near` of it.
// Whoever stands within `reach` of the mark brings the parasol there.
export const SHADE = { period: 480, swing: 1.5, near: 0.9, push: 0.9, back: 0.95, reach: 1.0 };   // s, m, m, m/s per pusher, m, m

export const SUMMER_UNLOCKS = {
  palm2:    { name: 'Coqueiro',             cost: 60,   pad: { x: -7.2, z: 1.8 },  after: [] },
  tideB:    { name: 'Segunda piscina',      cost: 100,  pad: { x: 1.4,  z: -7.6 }, after: ['palm2'] },
  vendor:   { name: 'Vendedor de biscoito', cost: 200,  pad: { x: 2.3,  z: -1.4 }, after: ['tideB'] },
  freezer:  { name: 'Picolé de coco',       cost: 340,  pad: { x: -2.6, z: 3.6 },  after: ['vendor'] },
  palm3:    { name: 'Coqueiro',             cost: 540,  pad: { x: -7.2, z: 4.8 },  after: ['freezer'] },
  arara:    { name: 'Arara caixa',          cost: 640,  pad: { x: 0.6,  z: 9.8 },  after: ['freezer'], helper: 'cashier' },
  tideC:    { name: 'Terceira piscina',     cost: 1000,  pad: { x: -2.6, z: -12.9 }, after: ['freezer'] },
  mico:     { name: 'Mico ajudante',        cost: 1480, pad: { x: -5.6, z: 9.4 },  after: ['tideC'], helper: 'picker' },
  acai:     { name: 'Barraca de açaí',      cost: 1800, pad: { x: 2.3,  z: 5.4 },  after: ['mico'] },
  chairsA:  { name: 'Cadeiras e guarda-sol', cost: 1900, pad: { x: 6.8, z: -7.4 }, after: ['acai'] },
  caramelo: { name: 'Caramelo garçom',      cost: 2100, pad: { x: 3.2,  z: 9.8 },  after: ['mico'], helper: 'waiter' },
  truck:    { name: 'Queijo coalho',        cost: 4000, pad: { x: 6.8,  z: 8.2 },  after: ['chairsA', 'caramelo'] },
  chairsB:  { name: 'Mais cadeiras',        cost: 5200, pad: { x: 6.8,  z: -12.0 }, after: ['truck'] },
  onca:     { name: 'Onça do guarda-sol',   cost: 6000, pad: { x: 0.6,  z: 9.8 },  after: ['arara', 'chairsB'], helper: 'shader' },
  net:      { name: 'Camarão do píer',      cost: 7200, pad: { x: 5.6,  z: -17.4 }, after: ['chairsB'] },
  caramela: { name: 'Caramela garçonete',   cost: 8700, pad: { x: 3.2,  z: 9.8 },  after: ['net', 'caramelo'], helper: 'waiter' },
  // a savings box for everything that is left over: nobody has to, before the end
  castle:   { name: 'Castelo de areia',     cost: 31500, pad: { x: -3.0, z: 10.6 }, after: ['palm2'], fills: {
    palm2: 100, tideB: 100, vendor: 100, freezer: 150, palm3: 150, arara: 200, tideC: 300, mico: 400, acai: 500, chairsA: 600, caramelo: 800,
    truck: 2000, chairsB: 2700, onca: 3400, net: 4000,
  } },
};

// The same six ids and effects as in spring; what they are called and cost may differ.
export const SUMMER_UPGRADES = {
  shoes:    { name: 'Chinelo de dedo',       about: 'Todos andam mais rápido',                 costs: [48, 160, 245, 1400, 6200] },
  basket:   { name: 'Sacola de praia',       about: 'Carregue mais 2 itens',                   costs: [58, 200, 300, 1900, 7000] },
  soil:     { name: 'Sol e água fresca',     about: 'Tudo cresce mais rápido',                 costs: [86, 220, 850, 4300] },
  machines: { name: 'Cozinha turbinada',     about: 'As máquinas trabalham mais rápido',       costs: [120, 320, 480, 3700] },
  service:  { name: 'Simpatia de praia',     about: 'Gorjetas maiores',                        costs: [100, 270, 390, 3300] },
  helpers:  { name: 'Lanchinho da equipe',   about: 'Ajudantes mais rápidos e mais fortes',    costs: [200, 560, 1500, 4700] },
};

export const SUMMER = {
  name: 'Verão', number: 2, level: 'Médio', about: 'Uma praia com coco, açaí, queijo coalho e camarão',
  after: 'spring',                            // the place that must be finished first
  world: { minX: -9, maxX: 9, minZ: -19.2, maxZ: 12.6 }, gate: { x: 0, z: 15.1 }, spawn: { x: -4, z: 1.35 },
  stations: SUMMER_STATIONS, unlocks: SUMMER_UNLOCKS, upgrades: SUMMER_UPGRADES,
  menu: ['aguaCoco', 'biscoito', 'picole', 'acai', 'queijoCoalho', 'camarao'],   // what guests order, once its station is open; later ones more often
  first: 'aguaCoco',                          // the first guest's order
  many: { 3: 'freezer', 4: 'acai' },           // up to so many of a dish per order, once this is unlocked
  ending: 'castle', prize: 'sandcastle',      // the unlock that finishes the place, and the hat that comes with it
  guests: ['sloth', 'anteater', 'wolf', 'toucan', 'coati', 'turtle'],
  helpers: { cashier: 'macaw', picker: 'tamarin', waiter: 'dog', shader: 'jaguar' },   // what a role looks like
  fetches: ['coco'],                          // what pickers bring to machines
  flies: ['cashier'],                         // roles that go straight, over everything
};
