// This person's shells and clothes. Read the closet again before every change, because the game may be open in two tabs.
import { PLACES } from '/shared/config.js';
import { CLOTHES, MAX_SHELLS, PRIZE, SLOTS, cleanLook, clothes } from '/shared/wardrobe.js';
import { keepSafe, pendingHelpedIn, prizes, rememberPrizes } from './keep.js';

export class Closet {
  constructor() {
    this.changed = () => {};
    if (this.load()) this.store(); // whole again before anything else happens
    // Who saw the ending of a spring before there was a wardrobe gets the hat now.
    const finished = [...Array(localStorage.length ?? 0).keys()].some((i) => /^celebrated(?::[^:]+)?$/.test(localStorage.key(i) ?? ''));
    if (finished) this.give(PRIZE);
  }
  // Returns whether a prize was missing in what is stored.
  load() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem('closet')); } catch {}
    this.shells = Number.isFinite(saved?.shells) ? Math.max(0, Math.min(MAX_SHELLS, Math.floor(saved.shells))) : 0;
    const stored = Array.isArray(saved?.owned) ? saved.owned : [];
    this.owned = [...new Set([...stored, ...prizes()].filter((id) => clothes(id) && CLOTHES[id].price !== 0))];
    rememberPrizes(this.owned);
    this.look = cleanLook(saved?.look);
    const texts = (list, max) => (Array.isArray(list) ? list : []).filter((x) => typeof x === 'string').slice(-max);
    this.seen = texts(saved?.seen, 100);     // payments that are already in `shells`
    this.helped = texts(saved?.helped, 20);  // spring: unchanged room ids
    this.helpedIn = pendingHelpedIn(saved?.helpedIn, this.owned);  // other places: place:room
    for (const slot of SLOTS) if (this.look[slot] && !this.owns(this.look[slot])) this.look[slot] = null;
    return this.owned.some((id) => !stored.includes(id));
  }
  store() {
    rememberPrizes(this.owned);
    localStorage.setItem('closet', JSON.stringify({ shells: this.shells, owned: this.owned, look: this.look, seen: this.seen.slice(-100), helped: this.helped.slice(-20), helpedIn: pendingHelpedIn(this.helpedIn, this.owned) }));
    keepSafe();
    this.changed();
  }
  owns(id) { return clothes(id)?.price === 0 || this.owned.includes(id); }
  // All new payments count; only those from the place on screen need a pop-up.
  collect(payments, room, shownPlace) {
    this.load();
    let total = 0, here = 0;
    for (const p of payments) {
      if (typeof p?.n !== 'string' || !Number.isSafeInteger(p.amount) || p.amount <= 0 || this.seen.includes(p.n)) continue;
      const place = p.place ?? 'spring';
      this.seen.push(p.n);
      total += p.amount;
      if (place === shownPlace) here += p.amount;
      if (!p.open || !room) continue;
      if (place === 'spring') {
        if (!this.helped.includes(room)) this.helped.push(room);
      } else if (Object.hasOwn(PLACES, place) && PLACES[place].prize && !this.owns(PLACES[place].prize)) {
        const key = `${place}:${room}`;
        const at = this.helpedIn.indexOf(key);
        if (at !== -1) this.helpedIn.splice(at, 1);
        this.helpedIn.push(key);
      }
    }
    if (total) {
      this.shells = Math.min(MAX_SHELLS, this.shells + total);
      this.store();
    }
    return here;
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
