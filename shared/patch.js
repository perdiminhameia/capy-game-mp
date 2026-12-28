// What changed between two views of the game: the server sends that instead of the whole view, the phone puts it together again.
// Views are never changed after they are made, so both sides keep the one they last agreed on, and what did not change is shared.
//
// A change is:   null: it is gone · a number, text, true or false: the new value · [value]: the new value, whatever it is
//                {key: change, …}: only these parts of an object changed
//                {at: {id: change, …}, ids: […]}: a list of things with ids; `ids` is there when who is in it, or their order, changed
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// The things of a list by id, or null when it is a list of something else.
function byId(list) {
  const things = new Map();
  for (const thing of list) {
    if (!isObject(thing) || typeof thing.id !== 'string' || things.has(thing.id)) return null;
    things.set(thing.id, thing);
  }
  return things;
}

function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => same(v, b[i]));
  if (!isObject(a) || !isObject(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && same(a[key], b[key]));
}

const whole = (v) => (v === null || typeof v === 'object' ? [v] : v);

// Returns undefined when nothing changed.
export function changes(from, to) {
  if (from === to) return undefined;
  if (isObject(from) && isObject(to)) {
    let out;
    for (const key of Object.keys(to)) {
      const change = Object.hasOwn(from, key) ? changes(from[key], to[key]) : whole(to[key]);
      if (change !== undefined) (out ??= {})[key] = change;
    }
    for (const key of Object.keys(from)) if (!Object.hasOwn(to, key)) (out ??= {})[key] = null;
    return out;
  }
  if (Array.isArray(from) && Array.isArray(to)) {
    const old = from.length && to.length ? byId(from) : null, now = old && byId(to);
    if (!now) return same(from, to) ? undefined : [to];
    const at = {};
    let any = false;
    for (const [id, thing] of now) {
      const change = old.has(id) ? changes(old.get(id), thing) : [thing];
      if (change !== undefined) { at[id] = change; any = true; }
    }
    const moved = from.length !== to.length || from.some(({ id }, i) => id !== to[i].id);
    return any || moved ? { at, ...(moved ? { ids: [...now.keys()] } : {}) } : undefined;
  }
  return whole(to);
}

// `from` with the change made. `from` itself stays as it is. Throws when the change does not belong to it.
export function patched(from, change) {
  if (change === undefined) return from;
  if (Array.isArray(change)) return change[0];
  if (!isObject(change)) return change;
  if (Array.isArray(from)) {
    const old = byId(from), { at, ids = from.map(({ id }) => id) } = change;
    return ids.map((id) => {
      if (!old.has(id) && !Array.isArray(at[id])) throw new Error('a change of something unknown');
      return patched(old.get(id), at[id]);
    });
  }
  if (!isObject(from)) throw new Error('a change of something unknown');
  const out = { ...from };
  for (const key of Object.keys(change)) {
    if (change[key] === null) delete out[key];
    else out[key] = patched(from[key], change[key]);
  }
  return out;
}
