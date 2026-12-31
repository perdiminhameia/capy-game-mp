// The safety copy of what only this phone knows: who it is, its shells and clothes, and the rooms it was in. Safari erases what
// pages store after a week without a visit; the copy lies in a cookie set by the server (/api/keep), which stays.
// `kept` in localStorage says that this storage and the copy have met. Without it the storage is new or was erased: the copy is
// fetched and joined with what there is before anything is written over it.
import { cleanLook, clothes } from '/shared/wardrobe.js';
import { PLACES } from '/shared/config.js';

const SAVE_AFTER = 1000, TRY_AGAIN = 30000, PATIENCE = 2500;
const ROOM_ID = /^[a-z0-9]{16}$/, PLAYER_ID = /^[A-Za-z0-9_-]{8,64}$/;
const list = (value) => (Array.isArray(value) ? value : []);
const read = (key, or) => { try { return JSON.parse(localStorage.getItem(key)) ?? or; } catch { return or; } };
const text = (value) => (typeof value === 'string' && value.length <= 24 ? value : null);
const otherPlaces = (value) => list(value).filter(key => typeof key === 'string' && /^[a-z]+:[a-z0-9]{1,16}$/.test(key));
// Keep each prize's newest rooms independently, so one place cannot evict another.
export function pendingHelpedIn(value, owned = [], limit = 20) {
  const eligible = otherPlaces(value).filter(key => { const id = key.split(':')[0]; const prize = Object.hasOwn(PLACES, id) && PLACES[id].prize; return prize && !list(owned).includes(prize); });
  const counts = {}, seen = new Set();
  return eligible.reverse().filter(key => { if (seen.has(key)) return false; seen.add(key); const id = key.split(':')[0]; return (counts[id] = (counts[id] || 0) + 1) <= limit; }).reverse();
}
// The prizes once more, on their own: a page of an older version leaves clothes it doesn't know out of `closet`, and a prize comes only once.
// Nothing is ever taken from this list, also not those that this version doesn't know.
export const prizes = () => list(read('prizes', [])).filter((id) => typeof id === 'string' && /^[a-zA-Z]{1,20}$/.test(id));
export function rememberPrizes(owned) {
  const had = prizes(), more = owned.filter((id) => clothes(id)?.prize && !had.includes(id));
  if (more.length) localStorage.setItem('prizes', JSON.stringify([...had, ...more]));
}
const encode = data => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(data)))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

export function pack() {
  const closet = read('closet', {}), get = (key) => localStorage.getItem(key), owned = [...new Set([...list(closet.owned), ...prizes()])];
  const data = { id: get('id'), n: get('name'), c: get('color'), s: closet.shells, o: owned, l: closet.look, h: list(closet.helped).slice(-4), r: list(read('myRooms', [])).map((room) => room?.id).filter((id) => ROOM_ID.test(id)) };
  // Keep the old spring history and room list intact if the cookie is already nearly full.
  const here = pendingHelpedIn(closet.helpedIn, owned, 4);
  while (here.length) {
    const copy = encode({ ...data, i: here });
    if (copy.length <= 900) return copy;
    const counts = {}; for (const key of here) { const id = key.split(':')[0]; counts[id] = (counts[id] || 0) + 1; }
    const most = Math.max(...Object.values(counts));
    here.splice(here.findIndex(key => counts[key.split(':')[0]] === most), 1);
  }
  return encode(data);
}
function unpack(data) {
  try {
    const bytes = Uint8Array.from(atob(data.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
    const value = JSON.parse(new TextDecoder().decode(bytes));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch { return null; }
}
// The whole answer in time, or an error.
async function ask(options) {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), PATIENCE);
  try {
    const response = await fetch('/api/keep', { signal: controller.signal, ...options });
    return { status: response.status, body: response.ok ? await response.json() : null };
  } finally { clearTimeout(timer); }
}

// Resolves to whether storage and copy have met. Never throws.
export async function restore() {
  if (localStorage.getItem('kept') === '1') return true;
  let data;
  try {
    const { body } = await ask();
    if (!body) return false;
    ({ data } = body);
  } catch { return false; }
  if (localStorage.getItem('kept') === '1') return true; // another tab was quicker
  const copy = typeof data === 'string' ? unpack(data) : null;
  if (copy) {
    // Who somebody was counts for more than what an empty page has made up meanwhile.
    if (PLAYER_ID.test(copy.id)) localStorage.setItem('id', copy.id);
    for (const [key, value] of [['name', copy.n], ['color', copy.c]]) if (text(value)) localStorage.setItem(key, value);
    // Earned here before the copy was found again: that comes on top. Clothes put on here meanwhile stay on.
    const here = read('closet', null), shells = (n) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
    const chosen = here?.look && JSON.stringify(cleanLook(here.look)) !== JSON.stringify(cleanLook());
    localStorage.setItem('closet', JSON.stringify({ ...here, shells: shells(here?.shells) + shells(copy.s), owned: [...new Set([...list(here?.owned), ...list(copy.o)])], helped: [...new Set([...list(copy.h), ...list(here?.helped)])], helpedIn: [...new Set([...otherPlaces(copy.i), ...otherPlaces(here?.helpedIn)])], look: chosen ? here.look : copy.l }));
    const rooms = list(read('myRooms', []));
    for (const id of list(copy.r)) if (ROOM_ID.test(id) && rooms.length < 8 && !rooms.some((room) => room?.id === id)) rooms.push({ id, name: 'Sua sala' }); // the lookup brings the name
    if (rooms.length) localStorage.setItem('myRooms', JSON.stringify(rooms));
  }
  localStorage.setItem('kept', '1');
  return true;
}

let timer = null, again = null, onRestored = () => {};
export const whenRestored = (fn) => { onRestored = fn; };
async function save(keepalive = false) {
  clearTimeout(timer); timer = null;
  clearTimeout(again); again = null;
  const met = localStorage.getItem('kept') === '1';
  let response = null;
  try {
    if (met || await restore()) {
      if (!met) onRestored();
      response = await ask({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: pack() }), keepalive });
    }
  } catch {}
  if (!response || response.status >= 500 || response.status === 429) again ??= setTimeout(save, TRY_AGAIN);
}
// Something worth keeping changed.
export function keepSafe() { timer ??= setTimeout(save, SAVE_AFTER); }
document.addEventListener('visibilitychange', () => { if (document.hidden && timer) save(true); });
