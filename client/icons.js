const paths = {
  pizza: '<circle cx="12" cy="12" r="9" fill="#edb164" stroke="#a05b30"/><circle cx="12" cy="12" r="7" fill="#ffe3a0" stroke="none"/><circle cx="9" cy="9" r="1.4" fill="#c74c38" stroke="none"/><circle cx="15" cy="10" r="1.4" fill="#c74c38" stroke="none"/><circle cx="12" cy="15" r="1.4" fill="#c74c38" stroke="none"/>',
  sound: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9c2 2 2 4 0 6m3-9c4 4 4 8 0 12"/>',
  mute: '<path d="M4 9h4l5-4v14l-5-4H4zM16 9l5 6m0-6-5 6"/>',
  emote: '<circle cx="12" cy="12" r="9"/><path d="M8 14c2 3 6 3 8 0M8 9h.01M16 9h.01"/>',
  upgrade: '<path d="M10.5 5l2.3 4.8 5.2.7-3.8 3.7.9 5.3-4.6-2.5-4.7 2.5.9-5.3L3 10.5l5.2-.7z"/><path d="M19.5 2.5v6M16.5 5.5h6"/>',
  heart: '<path d="M12 20S3 15 3 9c0-5 6-6 9-2 3-4 9-3 9 2 0 6-9 11-9 11z"/>',
  wave: '<path d="M7 12V5a2 2 0 014 0v5-7a2 2 0 014 0v7-5a2 2 0 014 0v9c0 4-3 7-7 7-3 0-5-2-7-5L3 13c-1-2 1-3 3-1l2 2"/>',
  laugh: '<circle cx="12" cy="12" r="9"/><path d="M7 9l2-1 2 1m2 0 2-1 2 1M8 14h8c0 4-8 4-8 0z"/>',
  shoes: '<path d="M4 8l5-2 3 6 7 2c2 1 2 4 0 4H5c-2 0-3-2-2-4zM8 10l3-1M4 18v2h16v-2"/>',
  basket: '<path d="M3 10h18l-2 9H5zM7 10l5-6 5 6M8 13v3m4-3v3m4-3v3"/>',
  soil: '<path d="M12 20V10m0 5C5 15 4 11 4 8c5 0 8 2 8 7zm0-3c0-5 3-7 8-7 0 4-2 7-8 7zM5 20h14"/>',
  machines: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/><circle cx="12" cy="12" r="7"/>',
  service: '<path d="M12 20S3 15 3 9c0-5 6-6 9-2 3-4 9-3 9 2 0 6-9 11-9 11z"/><path d="M8 11h.01M16 11h.01M9 14c2 2 4 2 6 0"/>',
  helpers: '<circle cx="12" cy="14" r="6"/><circle cx="6" cy="5" r="2"/><circle cx="12" cy="3" r="2"/><circle cx="18" cy="5" r="2"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M9 9h5a2 2 0 010 4h-4a2 2 0 000 4h5"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  hanger: '<path d="M9.5 6a2.5 2.5 0 113.4 2.3c-.6.3-.9.7-.9 1.4v.8"/><path d="M12 10.5l8.4 5.6c1.4 1 .8 2.9-.9 2.9h-15c-1.7 0-2.3-1.9-.9-2.9z"/>',
  shell: '<path fill="#f7a8bd" stroke="#c2607d" d="M12 20c-1.200 0-2-.5-2.600-1.200C5.500 17.500 2.500 14 2.700 10.500 3 6.500 7 4 12 4s9 2.500 9.300 6.500c.2 3.500-2.800 7-6.700 8.300C14 19.500 13.200 20 12 20z"/><path stroke="#c2607d" d="M12 18V5.500M10.500 18L6.500 7M13.500 18l4-11"/>',
  paw: '<g stroke="none" fill="currentColor"><ellipse cx="12" cy="16" rx="5" ry="4.200"/><ellipse cx="5.500" cy="10.500" rx="2.200" ry="2.800"/><ellipse cx="9.700" cy="6.500" rx="2.200" ry="3"/><ellipse cx="14.300" cy="6.500" rx="2.200" ry="3"/><ellipse cx="18.500" cy="10.500" rx="2.200" ry="2.800"/></g>',
  room: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
  trip: '<path d="M3 16h18l-3 4H6zM12 4v12M12 5l6 8h-6M10 7l-5 6h5"/>',
  spring: '<path d="M4 15c3-2 5 2 8 0s5 2 8 0M4 19c3-2 5 2 8 0s5 2 8 0M8 11c3-3-2-4 1-7m6 7c3-3-2-4 1-7"/>',
  autumn: '<path d="M4 20h16M6 20V9l6-5 6 5v11M10 20v-6h4v6"/>',
  summer: '<path d="M3 15c3-2 6-2 9 0s6 2 9 0M3 19c3-2 6-2 9 0s6 2 9 0M12 10V8m-7 3 2 1m12-1-2 1"/><path d="M8 13a4 4 0 0 1 8 0"/>',
};
export function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.upgrade}</svg>`;
}
// Little pictures of the places, in the game's colours: a whole one for choosing a season, a tiny mark for the lists.
const palm = '<path d="M27 37c2-7 2-15-1-21" fill="none" stroke="#9a6a3f" stroke-width="3.4" stroke-linecap="round"/><g fill="#4f9a5b"><path d="M26 17c-5-6-12-5-15 0 5-2 10-1 15 0z"/><path d="M26 17c-1-8-8-11-13-9 6 1 9 4 13 9z"/><path d="M26 17c3-8 10-9 14-6-5 0-9 2-14 6z"/><path d="M26 17c6-4 13-2 15 4-5-3-9-4-15-4z"/></g><circle cx="24.500" cy="19" r="2.400" fill="#8a5a34"/><circle cx="28.800" cy="19.200" r="2.400" fill="#75492a"/>';
const orange = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#f29a32"/><circle cx="${x - r * .35}" cy="${y - r * .35}" r="${r * .22}" fill="#ffd08a"/><path d="M${x} ${y - r}c${r * .2}-${r * .7} ${r * .9}-${r * .8} ${r * 1.2}-${r * .5}-${r * .3} ${r * .6}-${r * .8} ${r * .7}-${r * 1.2} ${r * .5}z" fill="#5f9e52"/>`;
const blossom = (x, y) => `<g fill="#f7a8bd">${[0, 72, 144, 216, 288].map(a => `<ellipse cx="${x}" cy="${y - 3.200}" rx="2.300" ry="3" transform="rotate(${a} ${x} ${y})"/>`).join('')}</g><circle cx="${x}" cy="${y}" r="1.700" fill="#ffd45e"/>`;
const grapes = '<path d="M31 13c0-4 3-6 7-6M32 13c-5-4-7-4-9-3" fill="none" stroke="#6c713c" stroke-width="2"/><g fill="#70405e"><circle cx="27" cy="16" r="4"/><circle cx="35" cy="16" r="4"/><circle cx="31" cy="21" r="4"/><circle cx="27" cy="23" r="4"/><circle cx="35" cy="23" r="4"/><circle cx="31" cy="28" r="4"/></g>';
const scenes = {
  spring: '<rect width="64" height="44" rx="12" fill="#fbe3b8"/><path d="M0 29c14-9 28-6 40-2s18 1 24-2v7c0 7-5 12-12 12H12C5 44 0 39 0 32z" fill="#a9c58c"/><ellipse cx="32" cy="33" rx="24" ry="9" fill="#d9c6a2"/><ellipse cx="32" cy="32.500" rx="20" ry="6.500" fill="#8fd0c6"/><path d="M19 22c-3-4 3-6 0-11M47 21c-3-4 3-6 0-11" fill="none" stroke="#fff" stroke-width="2.200" stroke-linecap="round"/>' + orange(32, 25, 8.500) + blossom(10, 12),
  summer: '<rect width="64" height="44" rx="12" fill="#bfe6ea"/><circle cx="49" cy="12" r="7" fill="#ffc93f"/><path d="M0 26c6-2 10 1 16 0s10-2 16 0 10 1 16 0 10-2 16 0v8H0z" fill="#4fb3bb"/><path d="M0 33c12-4 24-2 36 0s20 0 28-2v1c0 7-5 12-12 12H12C5 44 0 39 0 32z" fill="#f4d99b"/>' + palm,
  autumn: '<rect width="64" height="44" rx="12" fill="#f8d3a0"/><path d="M0 32q18-10 35-3t29-2v5q0 12-12 12H12Q0 44 0 32" fill="#d8894d"/>' + grapes,
};
const marks = {
  spring: ['0 0 20 20', orange(10, 11.500, 7)],
  summer: ['9 7 34 32', palm],
  autumn: ['20 5 22 26', grapes],
};
export const scene = (place) => scenes[place] ? `<svg class="scene" viewBox="0 0 64 44" aria-hidden="true">${scenes[place]}</svg>` : '';
export const mark = (place) => marks[place] ? `<svg class="mark" viewBox="${marks[place][0]}" aria-hidden="true">${marks[place][1]}</svg>` : '';
