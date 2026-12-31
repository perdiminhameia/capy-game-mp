// Clothes and what they cost. They only look nice: nothing here changes how the game plays.
// Shells ("conchinhas") belong to a person and live on their phone (client/closet.js); the simulation only says who earned some.
export const SLOTS = ['hat', 'shirt', 'shoes'];

// price 0: everybody has it. `prize`: not for sale, given for finishing a spring. `trail`: what the shoes leave behind (client/world/effects.js).
export const CLOTHES = {
  orange:    { slot: 'hat',   name: 'Laranjinha',         price: 0 },
  towel:     { slot: 'hat',   name: 'Toalhinha',          price: 0 },
  cap:       { slot: 'hat',   name: 'Boné virado',        price: 150 },
  frog:      { slot: 'hat',   name: 'Touca de sapo',      price: 400 },
  pineapple: { slot: 'hat',   name: 'Abacaxi',            price: 600 },
  ducks:     { slot: 'hat',   name: 'Torre de patinhos',  price: 800 },
  crown:     { slot: 'hat',   name: 'Coroa do Rei Capi',  price: 3000 },
  beach:     { slot: 'hat',   name: 'Chapéu de praia',    prize: true },
  sandcastle: { slot: 'hat',  name: 'Castelinho de areia', prize: true },
  pizza:     { slot: 'hat',   name: 'Chapéu de pizza',     prize: true },
  striped:   { slot: 'shirt', name: 'Camiseta listrada',  price: 0 },
  hawaii:    { slot: 'shirt', name: 'Camisa havaiana',    price: 150 },
  kimono:    { slot: 'shirt', name: 'Quimono florido',    price: 400 },
  bee:       { slot: 'shirt', name: 'Abelhinha',          price: 600 },
  float:     { slot: 'shirt', name: 'Boia de patinho',    price: 800 },
  socks:     { slot: 'shoes', name: 'Meia com chinelo',   price: 0 },
  boots:     { slot: 'shoes', name: 'Galochas amarelas',  price: 150, trail: 'drops' },
  lights:    { slot: 'shoes', name: 'Tênis de luzinha',   price: 400, trail: 'lights' },
  bunny:     { slot: 'shoes', name: 'Pantufas de coelho', price: 600, trail: 'hearts' },
  petals:    { slot: 'shoes', name: 'Sandálias de pétalas', price: 800, trail: 'petals' },
};
export const DREAM = 'crown';                 // always on show in the wardrobe
export const PRIZE = 'beach';                 // spring's; each place names its own (PLACES[…].prize)
export const MAX_SHELLS = 1e6;

const known = (id) => typeof id === 'string' && Object.hasOwn(CLOTHES, id);
export const clothes = (id) => (known(id) ? CLOTHES[id] : null);

// What somebody wears: {hat, shirt, shoes}, each an id or null. Whatever makes no sense is left out; nothing said at all: the orange.
export function cleanLook(look) {
  const said = look !== null && typeof look === 'object' && !Array.isArray(look);
  const out = {};
  for (const slot of SLOTS) {
    const id = said && Object.hasOwn(look, slot) ? look[slot] : undefined;
    out[slot] = clothes(id)?.slot === slot ? id : id === undefined && slot === 'hat' ? 'orange' : null;
  }
  return out;
}

// ---- Earning ---------------------------------------------------------------
// Everybody who did JOBS useful jobs (serving, filling a machine, collecting coins) since their last payment gets the same.
export const JOBS = 3;
export const shellsFor = (opened) => 40 + 10 * opened;  // for the opened-th thing: 50, 60 … 200, a whole spring 2000
// After the ending: this much, at most once per `every` seconds, when at least `guests` left happy since the last time.
export const AFTER = { shells: 20, every: 60, guests: 5 };
