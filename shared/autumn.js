// The farm kitchen of autumn. Pure data.
export const AUTUMN_ITEMS = {
  uva: { name: 'Uva', price: 0 }, sucoUva: { name: 'Suco de uva', price: 9 },
  pinhao: { name: 'Pinhão', price: 0 }, pinhaoQuente: { name: 'Pinhão quentinho', price: 26 },
  massa: { name: 'Massa', price: 0 }, mussarela: { name: 'Queijo', price: 0 }, tomate: { name: 'Tomate', price: 0 },
  cruaMucarela: { name: 'Pizza de muçarela para assar', price: 0 }, cruaMarguerita: { name: 'Pizza marguerita para assar', price: 0 },
  pizzaMucarela: { name: 'Pizza de muçarela', price: 88 }, pizzaMarguerita: { name: 'Pizza marguerita', price: 160 },
  banana: { name: 'Banana', price: 0 }, calabresa: { name: 'Calabresa', price: 0 }, cebola: { name: 'Cebola', price: 0 },
  cruaBanana: { name: 'Pizza de banana com canela para assar', price: 0 }, pizzaBanana: { name: 'Pizza de banana com canela', price: 230 },
  cruaCalabresa: { name: 'Pizza calabresa para assar', price: 0 }, pizzaCalabresa: { name: 'Pizza calabresa', price: 330 },
  pizzaGigante: { name: 'Pizza gigante', price: 0 },
};
const tubs = [[-1.03, -0.53], [0, -0.53], [1.03, -0.53]], tables = [[-1.35, -0.72], [0, -0.88], [1.35, -0.72]];
const source = (model, item, x, z, w, d, unlock, part = false) => ({ type: 'source', model, item, x, z, solid: { w, d }, reach: 1.2, every: 2.8, max: 6, ...(unlock && { unlock }), ...(part && { part }) });
const pool = (model, x, z, pile, menu, unlock) => ({ type: 'pool', model, x, z, solid: model === 'tub' ? { w: 3.8, d: 3 } : { w: 3.6, d: 2.6 }, reach: 1.3, seats: model === 'tub' ? tubs : tables, pile, menu, ...(model === 'table' && { group: true }), ...(unlock && { unlock }) });
const drinks = ['sucoUva', 'pinhaoQuente'], pizzas = ['pizzaMucarela', 'pizzaMarguerita', 'pizzaBanana', 'pizzaCalabresa'];
const bench = (x, z, unlock) => ({ type: 'bench', model: 'bench', x, z, solid: { w: 2.2, d: 1.4 }, reach: 1.2, unlock });
export const AUTUMN_STATIONS = {
  vine1: source('vine', 'uva', -2.1, -7, 1.8, 1.2),
  vine2: source('vine', 'uva', 1.4, -7, 1.8, 1.2, 'vine2'),
  press: { type: 'machine', model: 'press', from: 'uva', to: 'sucoUva', need: 2, time: 2.4, maxIn: 10, maxOut: 8, x: -2.1, z: -3.2, solid: { w: 1.8, d: 1.4 }, reach: 1.2 },
  araucaria1: source('araucaria', 'pinhao', 6.8, -8, 1.4, 1.4, 'pinhao'),
  araucaria2: source('araucaria', 'pinhao', 6.8, -11, 1.4, 1.4, 'araucaria2'),
  pot: { type: 'machine', model: 'pot', from: 'pinhao', to: 'pinhaoQuente', need: 1, time: 3, maxIn: 10, maxOut: 8, x: 2.8, z: -10.8, solid: { w: 1.8, d: 1.4 }, reach: 1.2, unlock: 'pinhao' },
  dough: source('dough', 'massa', -6.6, -10.3, 2, 1.4, 'pizza', true),
  dairy: source('dairy', 'mussarela', -6.3, -14.3, 2.4, 1.8, 'pizza', true),
  tomatoes: source('bed', 'tomate', -1.5, -14.1, 2.2, 1.4, 'tomate', true),
  benchA: bench(-6.6, -6.5, 'pizza'),
  oven: { type: 'oven', model: 'oven', x: -6.6, z: -2.5, solid: { w: 2.4, d: 1.8 }, reach: 1.2, maxIn: 4, maxOut: 4, time: 5, unlock: 'pizza' },
  tubA: pool('tub', 2, 4, { x: -0.6, z: 4 }, drinks),
  tubB: pool('tub', 7.3, 4, { x: 7.3, z: 6.2 }, drinks, 'tubB'),
  tableA: pool('table', -6.6, 4, { x: -6.6, z: 5.9 }, pizzas, 'pizza'),
  tableB: pool('table', 7.4, -16.5, { x: 7.4, z: -14.5 }, pizzas, 'tableB'),
  bananas: source('bananaTree', 'banana', 8.8, 11.3, 1.4, 1.4, 'banana', true),
  smokehouse: source('smokehouse', 'calabresa', 8.3, 0.6, 2, 1.8, 'calabresa', true),
  onions: source('bed', 'cebola', 8.3, 7.5, 2.2, 1.4, 'calabresa', true),
  dairy2: source('dairy', 'mussarela', -6.6, 7.6, 2.4, 1.8, 'dairy2', true),
  benchB: bench(3.3, 7.2, 'benchB'),
  tubC: pool('tub', -2.3, -10.6, { x: -2.3, z: -8.4 }, drinks, 'tubC'),
  tableC: pool('table', 2.8, -15.5, { x: 2.8, z: -13.5 }, pizzas, 'tableC'),
  festa: { type: 'feast', model: 'longTable', x: 5.6, z: -2.6, solid: { w: 5.6, d: 1.8 }, reach: 1.3,
    seats: [[-2.25, -0.55], [-1.35, -0.55], [-0.45, -0.55], [0.45, -0.55], [1.35, -0.55], [2.25, -0.55]], group: true,
    pile: { x: 6.2, z: -0.85 }, menu: ['pizzaGigante'], pays: 3.55, pause: 80, cart: { z: 0, start: -1, oven: -6.6, table: 5.6, reach: 1.6, walk: 2.2, speed: 1.1, bake: 6 }, unlock: 'festa' },
  forno: { type: 'decor', model: 'forno', x: -3.2, z: 8.6, solid: { w: 2.4, d: 2.2 }, reach: 0 },
  compost: { type: 'compost', model: 'compost', x: -8.85, z: 12.35, solid: { w: 1.3, d: 1.3 }, reach: 1.2 },
};
const padAt = id => { const { x, z } = AUTUMN_STATIONS[id]; return { x, z }; };
const cutia = { x: -6.2, z: 10 }, gamba = { x: 3.4, z: 10 };
export const AUTUMN_UNLOCKS = {
  vine2: { name: 'Mais uvas', cost: 60, pad: { x: 1.4, z: -7 }, after: [] },
  tubB: { name: 'Outra tina', cost: 70, pad: { x: 7.3, z: 4 }, after: ['vine2'] },
  pinhao: { name: 'Pinhão quentinho', cost: 100, pad: { x: 2.8, z: -10.8 }, after: ['tubB'] },
  pizza: { name: 'Pizza de muçarela', cost: 165, pad: { x: -6.6, z: -6.5 }, after: ['pinhao'] },
  gralha: { name: 'Gralha caixa', cost: 635, pad: { x: 0.8, z: 10 }, after: ['pizza'], helper: 'cashier' },
  araucaria2: { name: 'Mais pinhão', cost: 570, pad: { x: 6.8, z: -11 }, after: ['gralha'] },
  tableB: { name: 'Outra mesa', cost: 535, pad: { x: 7.4, z: -16.5 }, after: ['araucaria2'] },
  tomate: { name: 'Tomate e marguerita', cost: 1020, pad: { x: -1.5, z: -14.1 }, after: ['tableB'] },
  cutia: { name: 'Cutia ajudante', cost: 1300, pad: cutia, after: ['tomate'], helper: 'picker' },
  festa: { name: 'Mesa da pizza gigante', cost: 1400, pad: padAt('festa'), after: ['cutia'] },
  gamba: { name: 'Gambá garçom', cost: 1950, pad: gamba, after: ['festa'], helper: 'waiter' },
  benchB: { name: 'Segunda bancada', cost: 2050, pad: padAt('benchB'), after: ['gamba'] },
  banana: { name: 'Banana com canela', cost: 2650, pad: padAt('bananas'), after: ['benchB'] },
  tubC: { name: 'Mais uma tina', cost: 2700, pad: padAt('tubC'), after: ['banana'] },
  burrinho: { name: 'Burrinho do carrinho', cost: 3200, pad: { x: 6.2, z: 10 }, after: ['tubC'], helper: 'puller' },
  calabresa: { name: 'Pizza calabresa', cost: 2750, pad: padAt('smokehouse'), after: ['burrinho'] },
  tableC: { name: 'Mais uma mesa', cost: 3600, pad: padAt('tableC'), after: ['calabresa'] },
  gamba2: { name: 'Gambá garçonete', cost: 3400, pad: gamba, after: ['tableC'], helper: 'waiter' },
  cutia2: { name: 'Cutia ajudante', cost: 3850, pad: cutia, after: ['gamba2'], helper: 'picker' },
  dairy2: { name: 'Mais uma vaquinha', cost: 3700, pad: padAt('dairy2'), after: ['cutia2'] },
  luzes: { name: 'Varal de luzinhas', cost: 4350, pad: { x: -0.9, z: 1.5 }, after: ['dairy2'], tips: 0.15 },
  // Each purchase opens another share for saving, without making anybody pay early.
  forno: { name: 'Forno-capivara', cost: 21100, pad: { x: -3.2, z: 11 }, after: ['vine2'], fills: {
    vine2: 100, tubB: 100, pinhao: 200, pizza: 300, gralha: 300, araucaria2: 400, tableB: 500, tomate: 700, cutia: 900,
    festa: 100, gamba: 100, benchB: 100, banana: 150, tubC: 150, burrinho: 200, calabresa: 200, tableC: 250, gamba2: 300, cutia2: 350, dairy2: 400, luzes: 500,
  } },
};
export const AUTUMN_UPGRADES = {
  shoes: { name: 'Botina confortável', about: 'Todos andam mais rápido', costs: [48, 160, 245, 1400, 6200] },
  basket: { name: 'Cesto de vime', about: 'Carregue mais 2 itens', costs: [58, 200, 300, 1900, 7000] },
  soil: { name: 'Terra da fazenda', about: 'Tudo cresce mais rápido', costs: [86, 220, 850, 4300] },
  machines: { name: 'Cozinha caprichada', about: 'As máquinas trabalham mais rápido', costs: [120, 320, 480, 3700] },
  service: { name: 'Carinho da fazenda', about: 'Gorjetas maiores', costs: [100, 270, 390, 3300] },
  helpers: { name: 'Lanchinho da equipe', about: 'Ajudantes mais rápidos e mais fortes', costs: [200, 560, 1500, 4700] },
};
export const AUTUMN = {
  name: 'Outono', number: 3, level: 'Difícil', about: 'Uma fazenda com suco de uva, pinhão e pizza de forno a lenha', after: 'summer',
  world: { minX: -9.5, maxX: 9.5, minZ: -19.4, maxZ: 13 }, gate: { x: 0, z: 15.5 }, spawn: { x: 0.4, z: -4 },
  stations: AUTUMN_STATIONS, unlocks: AUTUMN_UNLOCKS, upgrades: AUTUMN_UPGRADES,
  menu: [...drinks, ...pizzas], first: 'sucoUva', many: { 3: 'pizza', 4: 'cutia' },
  recipes: {
    pizzaMucarela: { raw: 'cruaMucarela', parts: ['massa', 'mussarela'] },
    pizzaMarguerita: { raw: 'cruaMarguerita', parts: ['massa', 'mussarela', 'tomate'] },
    pizzaBanana: { raw: 'cruaBanana', parts: ['massa', 'mussarela', 'banana'] },
    pizzaCalabresa: { raw: 'cruaCalabresa', parts: ['massa', 'mussarela', 'calabresa', 'cebola'] },
  },
  ending: 'forno', prize: 'pizza', guests: ['sheep', 'owl', 'deer', 'squirrel', 'porcupine', 'guineafowl'], helpers: { cashier: 'gralha', picker: 'cutia', waiter: 'gamba', puller: 'burrinho' }, fetches: ['uva', 'pinhao'], flies: ['cashier'],
};
