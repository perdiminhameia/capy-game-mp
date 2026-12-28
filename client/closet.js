// This person's shells and clothes, kept on this phone (localStorage `closet`: {shells, owned, look}). Read again before every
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
    for (const slot of SLOTS) if (this.look[slot] && !this.owns(this.look[slot])) this.look[slot] = null;
  }
  store() {
    localStorage.setItem('closet', JSON.stringify({ shells: this.shells, owned: this.owned, look: this.look }));
    keepSafe();
    this.changed();
  }
  owns(id) { return clothes(id)?.price === 0 || this.owned.includes(id); }
  earn(amount) {
    if (!Number.isSafeInteger(amount) || amount <= 0) return;
    this.load();
    this.shells = Math.min(MAX_SHELLS, this.shells + amount);
    this.store();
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
