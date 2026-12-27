import { PLAYER_NAMES, ROOM_NAMES } from '/shared/names.js';
import { Rooms } from './rooms.js';

const $ = id => document.getElementById(id);
const pick = list => list[Math.floor(Math.random() * list.length)];
const validId = id => typeof id === 'string' && /^[a-z0-9]{16}$/.test(id);

export class PublicRooms {
  constructor({ onEnter }) {
    this.onEnter = onEnter;
    this.name = localStorage.getItem('name');
    if (!PLAYER_NAMES.includes(this.name)) this.name = pick(PLAYER_NAMES);
    this.showName();
    $('anotherName').onclick = () => {
      const names = PLAYER_NAMES.filter(n => n !== this.name);
      this.name = pick(names);
      this.showName();
    };
    $('roomClose').onclick = () => { $('roomSheet').hidden = true; };
    $('roomSheet').onclick = e => { if (e.target === $('roomSheet')) $('roomSheet').hidden = true; };
    const id = new URLSearchParams(location.search).get('room');
    this.invite = validId(id) ? id : null;
    this.list = this.read();
    this.fetchRooms();
  }
  showName() {
    $('madeUpName').textContent = this.name;
    localStorage.setItem('name', this.name);
  }
  playerName() { return this.name; }
  read() {
    try {
      const rooms = JSON.parse(localStorage.getItem('myRooms') || '[]');
      return Array.isArray(rooms) ? rooms.filter(r => validId(r.id) && typeof r.name === 'string').slice(0, 8) : [];
    } catch { return []; }
  }
  save() { localStorage.setItem('myRooms', JSON.stringify(this.list)); }
  remember(room) {
    if (!validId(room.id)) return;
    this.list = [{ id: room.id, name: room.name }, ...this.list.filter(r => r.id !== room.id)].slice(0, 8);
    this.save();
    this.invite = null;
    try { history.replaceState(null, '', location.pathname); } catch {}
  }
  async fetchRooms() {
    if (this.loading) return this.loading;
    const ids = [...new Set([...(this.invite ? [this.invite] : []), ...this.list.map(r => r.id)])].slice(0, 8);
    if (!ids.length) { this.render(); return; }
    this.loading = (async () => {
      try {
        const response = await fetch('/api/rooms/find', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!Array.isArray(data.rooms)) throw new Error();
        const found = data.rooms;
        this.list = this.list.filter(r => !ids.includes(r.id) || found.some(x => x.id === r.id)).map(r => {
          const match = found.find(x => x.id === r.id);
          return match ? { id: r.id, name: match.name } : r;
        });
        this.save();
        if (this.invite && !found.some(r => r.id === this.invite)) {
          this.invite = null;
          $('roomMessage').textContent = 'Essa sala não existe mais. Você pode começar outra.';
          try { history.replaceState(null, '', location.pathname); } catch {}
        }
        this.found = found;
      } catch { $('roomMessage').textContent = 'Não consegui procurar as salas. Tente de novo daqui a pouco.'; }
      this.render();
    })();
    try { await this.loading; } finally { this.loading = null; }
  }
  render() {
    const target = this.invite ? this.found?.find(r => r.id === this.invite) : this.list[0];
    $('inviteText').hidden = !this.invite;
    $('inviteText').textContent = this.invite ? (target ? `Você recebeu um convite para ${target.name}` : 'Você recebeu um convite.') : '';
    $('play').textContent = target ? `Jogar em ${target.name}` : this.invite ? 'Entrar na sala' : 'Começar a jogar';
    const box = $('publicRooms');
    box.replaceChildren();
    for (const room of this.list) {
      const row = document.createElement('div'); row.className = 'public-room-row';
      const enter = document.createElement('button'); enter.type = 'button'; enter.className = 'secondary'; enter.textContent = room.name;
      enter.onclick = () => this.onEnter({ id: room.id });
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'secondary'; remove.textContent = '×';
      remove.setAttribute('aria-label', `Tirar ${room.name} desta lista`);
      remove.onclick = () => { this.list = this.list.filter(r => r.id !== room.id); this.save(); this.render(); };
      row.append(enter, remove); box.append(row);
    }
    if (this.list.length || this.invite) {
      const create = document.createElement('button'); create.type = 'button'; create.className = 'secondary'; create.textContent = 'Começar outra sala';
      create.onclick = () => this.createRoom(); box.append(create);
    }
  }
  async enterFromForm() {
    if (this.loading) await this.loading;
    const id = this.invite || this.list[0]?.id;
    if (id) this.onEnter({ id });
    else await this.createRoom();
  }
  async createRoom() {
    if (this.creating) return;
    this.creating = true;
    try {
      const response = await fetch('/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: pick(ROOM_NAMES) }) });
      const data = await response.json();
      if (response.ok && validId(data.id)) this.onEnter({ id: data.id });
      else $('roomMessage').textContent = data.error === 'wait' ? 'Muitas tentativas. Espere um pouco e tente de novo.' : data.error === 'max' ? 'Não cabem mais salas agora. Tente mais tarde.' : 'Não deu para criar a sala. Tente de novo.';
    } catch { $('roomMessage').textContent = 'Não deu para criar a sala. Tente de novo.'; }
    finally { this.creating = false; }
  }
  showJoinError({ code, room }) {
    $('error').hidden = true;
    $('roomMessage').textContent = ({ room: 'Essa sala não existe mais. Você pode começar outra.', full: 'Essa sala está cheia. Tente de novo mais tarde.', crowded: 'Tem muita gente jogando agora. Tente de novo daqui a pouco.', wait: 'Muitas tentativas. Espere um pouco e tente de novo.' })[code] || 'Não deu para entrar. Tente de novo.';
    this.render();
  }
  openRoomSheet(options) { Rooms.prototype.openRoomSheet.call(this, { ...options, room: { ...options.room, code: null }, lan: location.origin }); }
}
