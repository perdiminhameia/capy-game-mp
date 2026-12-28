import { PLAYER_NAMES, ROOM_NAMES } from '/shared/names.js';
import { closeRoomSheet, knownPlace, labelPlay, placeLine, placeTag, Rooms, seasonPicker, startText } from './rooms.js';
import { keepSafe } from './keep.js';

const $ = id => document.getElementById(id);
const LOOKUP_FAILED = 'Não consegui procurar as salas. Tentando de novo…';
const pick = list => list[Math.floor(Math.random() * list.length)];
const validId = id => typeof id === 'string' && /^[a-z0-9]{16}$/.test(id);
// What a phone remembers of a room; where it was, only when that is a place this page knows.
const entry = (id, name, place) => ({ id, name, ...(knownPlace(place) && { place }) });

async function post(url, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller.signal });
    const data = await response.json();
    return { response, data };
  } finally { clearTimeout(timer); }
}

export class PublicRooms {
  constructor({ onEnter }) {
    this.onEnter = onEnter;
    this.name = this.keptName() ?? pick(PLAYER_NAMES);
    this.roomName = pick(ROOM_NAMES);
    this.showNames();
    this.season = seasonPicker($('publicSeasonChoice'), () => { $('roomMessage').textContent = ''; this.render(); });
    $('anotherName').onclick = () => { this.name = pick(PLAYER_NAMES.filter(n => n !== this.name)); this.renamed = true; this.showNames(); };
    $('anotherRoomName').onclick = () => { this.roomName = pick(ROOM_NAMES.filter(n => n !== this.roomName)); this.showNames(); };
    $('roomClose').onclick = closeRoomSheet;
    $('roomSheet').onclick = e => { if (e.target === $('roomSheet')) closeRoomSheet(); };
    const id = new URLSearchParams(location.search).get('room');
    this.invite = validId(id) ? id : null;
    this.list = this.read();
    this.render();
    this.fetchRooms();
  }
  showNames() {
    $('madeUpName').textContent = this.name;
    $('madeUpRoomName').textContent = this.roomName;
    localStorage.setItem('name', this.name);
  }
  playerName() { return this.name; }
  keptName() { const name = localStorage.getItem('name'); return PLAYER_NAMES.includes(name) ? name : null; }
  // The safety copy came late (keep.js): the name and rooms of before are back, unless a new name was chosen meanwhile.
  restored() {
    if (!this.renamed) this.name = this.keptName() ?? this.name;
    this.showNames();
    this.list = this.read();
    if ($('start').hidden) return;
    this.render();
    this.fetchRooms(true);
  }
  read() {
    try {
      const rooms = JSON.parse(localStorage.getItem('myRooms') || '[]');
      return Array.isArray(rooms) ? rooms.filter(r => validId(r?.id) && typeof r.name === 'string').slice(0, 8).map(r => entry(r.id, r.name, r.place)) : [];
    } catch { return []; }
  }
  save() { localStorage.setItem('myRooms', JSON.stringify(this.list)); keepSafe(); }
  remember(room, entered = true) {
    if (!validId(room.id)) return;
    const list = this.read(), before = list.find(r => r.id === room.id);
    this.list = [entry(room.id, room.name, room.place ?? before?.place), ...list.filter(r => r.id !== room.id)].slice(0, 8);
    this.save();
    if (entered) {
      this.invite = null;
      try { history.replaceState(null, '', location.pathname); } catch {}
    }
    this.render();
  }
  // The room is at another place now: the list says so also before the next lookup.
  moved(id, place) {
    const list = this.read(), room = list.find(r => r.id === id);
    if (!room || room.place === place) return;
    this.list = list.map(r => r === room ? entry(id, r.name, place) : r);
    this.save();
    this.render();
  }
  async fetchRooms(preserveMessage = false) {
    if (this.loading) return this.loading;
    const ids = [...new Set([...(this.invite ? [this.invite] : []), ...this.read().map(r => r.id)])].slice(0, 8);
    if (!ids.length) { this.lookupWorked(); this.render(); return; }
    if (!preserveMessage) this.clearLookupMessage();
    $('publicLookup').hidden = false;
    this.loading = (async () => {
      try {
        const { response, data } = await post('/api/rooms/find', { ids });
        if (!response.ok || !Array.isArray(data.rooms)) throw new Error();
        const found = data.rooms;
        this.list = this.read().filter(r => !ids.includes(r.id) || found.some(x => x.id === r.id)).map(r => {
          const match = found.find(x => x.id === r.id);
          return match ? entry(r.id, match.name, match.place ?? r.place) : r;
        });
        this.save();
        if (this.invite && ids.includes(this.invite) && !found.some(r => r.id === this.invite)) {
          this.invite = null;
          $('roomMessage').textContent = 'Essa sala não existe mais. Você pode começar outra.';
          try { history.replaceState(null, '', location.pathname); } catch {}
        }
        if (this.refused && found.some(r => r.id === this.refused)) $('roomMessage').textContent = 'Não consegui abrir essa sala agora. Tente de novo mais tarde.';
        this.refused = null;
        this.found = found;
        this.lookupWorked();
      } catch {
        this.lookupFailed = true;
        if (!$('roomMessage').textContent.trim()) $('roomMessage').textContent = LOOKUP_FAILED; // what a tap came to matters more
        this.retryLookup();
      }
      $('publicLookup').hidden = true;
      this.render();
    })();
    try { await this.loading; } finally { this.loading = null; }
  }
  clearLookupMessage() { if ($('roomMessage').textContent === LOOKUP_FAILED) $('roomMessage').textContent = ''; }
  lookupWorked() {
    this.lookupFailed = false;
    clearTimeout(this.retryTimer);
    this.clearLookupMessage();
  }
  retryLookup() {
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => {
      if (!this.lookupFailed) return;
      if (!$('start').hidden && !document.hidden) this.fetchRooms();
      else this.retryLookup();
    }, 5000);
  }
  render() {
    const making = !!this.creatingNew || !(this.invite || this.list.length);
    const target = this.creatingNew ? null : this.invite ? this.found?.find(r => r.id === this.invite) : this.list[0];
    const place = making ? this.season.place : knownPlace(target?.place);
    $('inviteText').hidden = !this.invite || !!this.creatingNew;
    $('inviteText').textContent = this.invite ? (target ? `Você recebeu um convite para ${target.name}` : 'Você recebeu um convite.') : '';
    $('play').disabled = !!this.creating;
    $('play').textContent = this.creating ? 'Só um instante…' : target ? `Jogar em ${target.name}` : this.invite && !this.creatingNew ? 'Entrar na sala' : startText(this.season.place);
    labelPlay(making ? null : place); // while making a room the cards above say it
    document.querySelector('.intro').textContent = placeLine(place);
    $('publicSeason').hidden = !making;
    this.season.disabled = !!this.creating;
    $('publicRoomName').hidden = !making;
    $('anotherRoomName').disabled = !!this.creating;
    const privacy = document.querySelector('.privacy-link');
    privacy.href = this.invite ? `/privacidade?room=${encodeURIComponent(this.invite)}` : '/privacidade';
    const box = $('publicRooms');
    box.replaceChildren();
    const rooms = this.creatingNew ? [] : this.list;
    if (rooms.length) {
      const title = document.createElement('p'); title.className = 'list-title'; title.textContent = 'SUAS SALAS';
      box.append(title);
    }
    for (const room of rooms) {
      const row = document.createElement('div'); row.className = 'public-room-row room-wrap';
      const enter = document.createElement('button'); enter.type = 'button'; enter.className = 'room-row' + (room.id === target?.id ? ' last' : '');
      const name = document.createElement('span'); name.className = 'room-name'; name.textContent = room.name;
      enter.append(name);
      const tag = placeTag(room.place);
      if (tag) enter.append(tag);
      enter.disabled = !!this.creating;
      enter.onclick = () => { $('roomMessage').textContent = ''; this.onEnter({ id: room.id }); };
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'room-delete'; remove.textContent = '×';
      remove.setAttribute('aria-label', `Tirar ${room.name} desta lista`);
      remove.onclick = () => {
        if (!confirm('Tirar da lista? Sem o convite, não dá para voltar.')) return;
        this.forget(room.id);
        if (!this.list.length && !this.invite) this.lookupWorked();
        this.render();
      };
      row.append(enter, remove); box.append(row);
    }
    if (this.list.length || this.invite) {
      const create = document.createElement('button'); create.type = 'button'; create.className = 'secondary';
      create.textContent = this.creating ? 'Só um instante…' : this.creatingNew ? 'Voltar' : 'Começar outra sala'; create.disabled = !!this.creating;
      create.onclick = () => {
        this.creatingNew = !this.creatingNew;
        $('roomMessage').textContent = '';
        this.season.reset();
        this.render();
        $('start').scrollTop = 0;
      };
      box.append(create);
    }
  }
  enterFromForm() {
    if (this.creating) return;
    $('roomMessage').textContent = '';
    const id = this.creatingNew ? null : this.invite || this.list[0]?.id;
    if (id) this.onEnter({ id });
    else this.createRoom();
  }
  async createRoom() {
    if (this.creating) return;
    $('roomMessage').textContent = '';
    this.creating = true;
    const name = this.roomName, place = this.season.place;
    this.render();
    try {
      const { response, data } = await post('/api/rooms', { name, ...(place !== 'spring' && { place }) });
      if (response.ok && validId(data.id)) {
        this.remember({ id: data.id, name, place }, false);
        this.invite = null; this.creatingNew = false;
        try { history.replaceState(null, '', location.pathname); } catch {}
        this.onEnter({ id: data.id });
      } else $('roomMessage').textContent = data.error === 'wait' ? 'Muitas tentativas. Espere um pouco e tente de novo.' : data.error === 'max' ? 'Não cabem mais salas agora. Tente mais tarde.' : 'Não deu para criar a sala. Tente de novo.';
    } catch { $('roomMessage').textContent = 'Não deu para criar a sala. Tente de novo.'; }
    finally { this.creating = false; this.render(); }
  }
  forget(id) { this.list = this.read().filter(r => r.id !== id); this.save(); }
  showJoinError({ code, room }) {
    // Gone, or only not to be opened right now: this phone may hold the family's only link, so nothing but a lookup lets go of it.
    this.refused = code === 'room' ? room : null;
    $('error').hidden = true;
    $('roomMessage').textContent = ({ room: 'Essa sala não existe mais. Você pode começar outra.', full: 'Essa sala está cheia. Tente de novo mais tarde.', crowded: 'Tem muita gente jogando agora. Tente de novo daqui a pouco.', wait: 'Muitas tentativas. Espere um pouco e tente de novo.', timeout: 'Não consegui entrar na sala. Confira a conexão e tente de novo.' })[code] || 'Não deu para entrar. Tente de novo.';
    this.render();
    $('roomMessage').scrollIntoView({ block: 'nearest' }); // the tap may have been far down the list
  }
  openRoomSheet(options) { Rooms.prototype.openRoomSheet.call(this, { ...options, room: { ...options.room, code: null }, lan: location.origin }); }
}
