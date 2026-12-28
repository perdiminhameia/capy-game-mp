// This person's shells and clothes, kept on this phone (localStorage `closet`: {shells, owned, look, seen, helped}). Read again before every
// change, because the game may be open in two tabs.
import { CLOTHES, MAX_SHELLS, PRIZE, SLOTS, cleanLook, clothes } from '/shared/wardrobe.js';
import { keepSafe } from './keep.js';

export class Closet {
  constructor() {
    this.changed = () => {};
    this.load();
    // Who saw the ending of a spring before there was a wardrobe gets the hat now.
    const finished = [...Array(localStorage.length ?? 0).keys()].some((i) => /^celebrated(:|$)/.test(localStorage.key(i) ?? ''));
    if (finished) this.give(PRIZE);
  }
  load() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem('closet')); } catch {}
    this.shells = Number.isFinite(saved?.shells) ? Math.max(0, Math.min(MAX_SHELLS, Math.floor(saved.shells))) : 0;
    this.owned = [...new Set((Array.isArray(saved?.owned) ? saved.owned : []).filter((id) => clothes(id) && CLOTHES[id].price !== 0))];
    this.look = cleanLook(saved?.look);
    const texts = (list, max) => (Array.isArray(list) ? list : []).filter((x) => typeof x === 'string').slice(-max);
    this.seen = texts(saved?.seen, 100);     // payments that are already in `shells`
    this.helped = texts(saved?.helped, 20);  // rooms in which this person helped to open something
    for (const slot of SLOTS) if (this.look[slot] && !this.owns(this.look[slot])) this.look[slot] = null;
  }
  store() {
    localStorage.setItem('closet', JSON.stringify({ shells: this.shells, owned: this.owned, look: this.look, seen: this.seen, helped: this.helped }));
    keepSafe();
    this.changed();
  }
  owns(id) { return clothes(id)?.price === 0 || this.owned.includes(id); }
  // Payments the server holds for us, some perhaps for the second time. Returns how much of it is new.
  collect(payments, room) {
    this.load();
    const fresh = payments.filter((p) => typeof p?.n === 'string' && Number.isSafeInteger(p.amount) && p.amount > 0 && !this.seen.includes(p.n));
    if (!fresh.length) return 0;
    const amount = fresh.reduce((sum, p) => sum + p.amount, 0);
    this.shells = Math.min(MAX_SHELLS, this.shells + amount);
    this.seen.push(...fresh.map((p) => p.n));
    if (fresh.some((p) => p.open) && !this.helped.includes(room)) this.helped.push(room);
    this.store();
    return amount;
  }
  give(id) {
    this.load();
    if (!clothes(id) || this.owns(id)) return false;
    this.owned.push(id);
    this.store();
    return true;
  }
  buy(id) {
    this.load();
    const price = clothes(id)?.price;
    if (!price || this.owns(id) || price > this.shells) return false;
    this.shells -= price;
    this.owned.push(id);
    this.look[CLOTHES[id].slot] = id;
    this.store();
    return true;
  }
  // Puts it on, or takes it off when it is worn.
  toggle(id) {
    this.load();
    if (!this.owns(id)) return;
    const { slot } = CLOTHES[id];
    this.look[slot] = this.look[slot] === id ? null : id;
    this.store();
  }
}
