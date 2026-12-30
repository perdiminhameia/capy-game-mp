import { PLACES, ROOM_NAME_MAX } from '/shared/config.js';
import { icon, mark, scene } from './icons.js';

const $ = (id) => document.getElementById(id);
const DIGITS = /^\d{4}$/;
const isLocalHost = () => location.hostname === 'localhost' || /^127\./.test(location.hostname);

function readStoredRoom() {
  try {
    const value = JSON.parse(localStorage.getItem('room') || 'null');
    return value && typeof value.id === 'string' ? value : null;
  } catch { return null; }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export const placeId = S => Object.hasOwn(PLACES, S?.place) ? S.place : 'spring';
export const placeTitle = id => `${PLACES[id].name} · ${PLACES[id].level}`;
export const seasonTitle = id => `Nível ${PLACES[id].number} · ${PLACES[id].name}`;
export const knownPlace = id => typeof id === 'string' && Object.hasOwn(PLACES, id) ? id : null;
// The words that belong together for each place; unknown places use the garden.
const placeCopy = {
  spring: { line: 'Cuidem juntos de uma fonte termal.', start: 'Começar a jogar', create: 'Criar sala', article: 'a ' },
  summer: { line: 'Cuidem juntos de uma praia.', start: 'Começar na praia', create: 'Criar sala na praia', article: 'o ' },
  autumn: { line: 'Cuidem juntos de uma fazenda.', start: 'Começar na fazenda', create: 'Criar sala na fazenda', article: 'o ' },
};
const copyFor = id => placeCopy[id] || placeCopy.spring;
export const placeLine = id => copyFor(id).line;
export const startText = id => copyFor(id).start;

// The small tag of the lists: where a room is now. A place nobody knows says nothing.
export function placeTag(id) {
  if (!knownPlace(id)) return null;
  const tag = el('span', 'place-tag');
  tag.dataset.place = id;
  tag.innerHTML = mark(id);
  tag.append(seasonTitle(id));
  return tag;
}
// Under the words of a button that enters; drawn by the style sheet, so that the button's own text stays what it does.
export function labelPlay(id, button = $('play')) {
  if (knownPlace(id)) button.dataset.placeLabel = seasonTitle(id);
  else delete button.dataset.placeLabel;
}

// Where a new room begins: one card for each of the PLACES, a radio group for screen readers. Spring is chosen at first.
export function seasonPicker(box, onChange) {
  const ids = Object.keys(PLACES);
  let chosen = ids[0];
  const show = () => [...box.children].forEach((card) => {
    const on = card.dataset.place === chosen;
    card.setAttribute('aria-checked', String(on));
    card.tabIndex = on ? 0 : -1;
  });
  const choose = (id) => {
    if (id === chosen) return;
    chosen = id;
    show();
    onChange();
  };
  box.replaceChildren(...ids.map((id, i) => {
    const place = PLACES[id], card = el('button', 'season');
    card.type = 'button';
    card.dataset.place = id;
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-label', `${seasonTitle(id)}, ${place.level}`);
    card.innerHTML = scene(id);
    const words = el('span', 'season-words');
    words.append(el('span', 'season-number', `Nível ${place.number}`), el('b', 'season-name', place.name), el('span', 'season-level', place.level));
    card.append(words);
    card.onclick = () => choose(id);
    card.onkeydown = (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      choose(ids[(i + step + ids.length) % ids.length]);
      box.querySelector('[aria-checked=true]').focus();
    };
    return card;
  }));
  show();
  return {
    get place() { return chosen; },
    reset() { choose(ids[0]); },
    set disabled(value) { for (const card of box.children) card.disabled = value; },
  };
}

export const finishedIn = (S, id) => S.doneIn?.includes(id) || (placeId(S) === id &&
  !!PLACES[id].unlocks[PLACES[id].ending] && (S.done || S.unlocked[PLACES[id].ending]));
// `open`: places of a room that began there, open without the one before being finished.
export const canTravel = (S, to) => Object.hasOwn(PLACES, to) && placeId(S) !== to &&
  (!PLACES[to].after || !!S.open?.includes(to) || finishedIn(S, PLACES[to].after));
export const placeWithArticle = id => copyFor(id).article + PLACES[id].name;

export function closeRoomSheet() {
  $('roomSheet').hidden = true;
  $('room').focus({ preventScroll: true });
}

export function showPlaces(S, onTravel, waiting) {
  const box = $('places');
  if ($('roomSheet').hidden) return;
  const current = placeId(S), busy = !!S.trip || waiting;
  const signature = JSON.stringify([current, busy, Object.keys(PLACES).map(id => [finishedIn(S, id), canTravel(S, id)])]);
  if (box.dataset.signature === signature) return;
  box.dataset.signature = signature;
  const focused = box.contains(document.activeElement) ? document.activeElement.dataset.to : null;
  box.replaceChildren();
  for (const [id, place] of Object.entries(PLACES)) {
    const here = id === current, done = finishedIn(S, id), open = canTravel(S, id);
    const card = el('article', 'place-card' + (here ? ' here' : ''));
    card.dataset.place = id;
    if (here) card.setAttribute('aria-current', 'location');
    const title = el('h4', null, seasonTitle(id));
    title.append(el('span', 'place-level', place.level));
    if (done) {
      const star = el('span', 'place-star', '★');
      star.setAttribute('role', 'img');
      star.setAttribute('aria-label', 'Concluída');
      title.append(' ', star);
    }
    card.append(title, el('p', null, place.about));
    if (here) card.append(el('b', 'place-status', 'Vocês estão aqui'));
    else if (!open) card.append(el('b', 'place-status', `Terminem ${placeWithArticle(place.after)} para abrir`));
    else {
      const button = el('button', 'place-go', 'Vamos!');
      button.type = 'button';
      button.dataset.to = id;
      button.setAttribute('aria-label', `Vamos! ${place.name}`);
      button.disabled = busy;
      button.onclick = () => onTravel(id);
      card.append(button);
    }
    box.append(card);
  }
  if (focused) (box.querySelector(`[data-to="${focused}"]:enabled`) || $('roomClose')).focus({ preventScroll: true });
}

export function inviteLink(room, lan) {
  const base = isLocalHost() ? lan : location.origin;
  if (!base) return null;
  return `${base}/?room=${encodeURIComponent(room.id)}${room.code ? `&code=${encodeURIComponent(room.code)}` : ''}`;
}

export async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through to the old way */ }
  }
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.append(field);
  field.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  field.remove();
  return ok;
}

const PANELS = { code: 'codePrompt', new: 'newRoomPanel', delete: 'deleteConfirm' };

export class Rooms {
  constructor({ onEnter }) {
    this.onEnter = onEnter;
    this.list = [];
    this.loaded = false;
    this.pendingRoom = null;
    this.deleteTarget = null;
    this.newLocked = false;
    this.openPanelId = null;
    this.renderSignature = null;
    const params = new URLSearchParams(location.search);
    // A code that is not exactly 4 digits counts as missing: the server would answer 'bad'.
    this.invite = params.has('room')
      ? { id: params.get('room'), code: DIGITS.test(params.get('code') || '') ? params.get('code') : null }
      : null;
    this.inviteHandled = false;

    this.season = seasonPicker($('newRoomSeason'), () => this.showSeason());
    $('newRoom').onclick = () => this.openNewRoom();
    $('newRoomCancel').onclick = () => this.setPanel(null);
    $('newRoomOpen').onclick = () => this.setNewLocked(false);
    $('newRoomLocked').onclick = () => this.setNewLocked(true);
    $('createRoom').onclick = () => this.createRoom();
    $('codeEnter').onclick = () => this.submitCode();
    $('codeCancel').onclick = () => { this.pendingRoom = null; this.setPanel(null); };
    $('deleteConfirmBtn').onclick = () => this.confirmDelete();
    $('deleteCancel').onclick = () => { this.deleteTarget = null; this.setPanel(null); };
    $('roomClose').onclick = closeRoomSheet;
    $('roomSheet').onclick = (e) => { if (e.target === $('roomSheet')) closeRoomSheet(); };
    // Enter in a panel field does that panel's own action, never the form's.
    const onEnterKey = (id, action) => $(id).addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); action(); }
    });
    onEnterKey('roomCode', () => this.submitCode());
    onEnterKey('newRoomName', () => this.createRoom());
    onEnterKey('newRoomCode', () => this.createRoom());
    onEnterKey('deleteCode', () => this.confirmDelete());
    // Keep the focused field in view when the on-screen keyboard opens.
    $('start').addEventListener('focusin', (e) => {
      if (e.target.matches?.('input')) setTimeout(() => e.target.scrollIntoView?.({ block: 'nearest' }), 300);
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !$('start').hidden) this.fetchRooms();
    });
    this.timer = setInterval(() => {
      if (!document.hidden && !$('start').hidden) this.fetchRooms();
    }, 3000);
    this.fetchRooms();
  }

  rememberedCode(roomId) {
    const stored = readStoredRoom();
    return stored && stored.id === roomId && DIGITS.test(stored.code || '') ? stored.code : null;
  }

  // Only the field counts: a stored name must not let an empty field through.
  playerName() {
    return ($('name').value || '').trim();
  }

  requireName() {
    if (this.playerName()) return true;
    $('roomMessage').textContent = 'Escreva seu nome primeiro.';
    $('name').focus();
    return false;
  }

  async fetchRooms() {
    let data;
    try {
      const response = await fetch('/api/rooms', { headers: { 'Cache-Control': 'no-store' } });
      if (!response.ok) throw new Error(String(response.status));
      data = await response.json();
    } catch {
      if (!this.loaded) $('roomMessage').textContent = 'Não consegui carregar as salas. Tentando de novo…';
      return;
    }
    this.list = Array.isArray(data.rooms) ? data.rooms : [];
    if (!this.loaded) $('roomMessage').textContent = ''; // the trouble is over
    this.loaded = true;
    if (this.invite && !this.inviteHandled) {
      this.inviteHandled = true;
      try { history.replaceState(null, '', location.pathname); } catch { /* address bar stays, harmless */ }
    }
    // Rebuild only when the data (or the last room) actually changed, so a
    // poll never yanks a row from under a finger.
    const signature = JSON.stringify(this.list) + '|' + JSON.stringify(readStoredRoom());
    if (signature !== this.renderSignature) {
      this.renderSignature = signature;
      this.render();
    }
  }

  render() {
    const listEl = $('roomList');
    listEl.replaceChildren();
    const last = readStoredRoom();
    for (const room of this.list) {
      const full = room.players >= room.places;
      const wrap = el('div', 'room-wrap');
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'room-row' + (full ? ' full' : '') + (last && last.id === room.id ? ' last' : '');
      row.disabled = full;
      const tag = placeTag(room.place);
      row.setAttribute('aria-label', tag ? `${room.name}, ${seasonTitle(room.place)}` : room.name);
      row.append(el('span', 'room-name', room.name));
      if (tag) row.append(tag);
      if (room.locked) {
        const lock = el('span', 'room-lock');
        lock.innerHTML = icon('lock');
        row.append(lock);
      }
      row.append(el('span', 'room-count', `${room.players} de ${room.places}`));
      if (full) row.append(el('span', 'room-full', 'Cheia'));
      if (last && last.id === room.id) row.append(el('span', 'room-last', 'Última sala'));
      if (!full) row.onclick = () => this.enterRoom(room.id);
      wrap.append(row);
      if (room.players === 0 && !room.first) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'room-delete';
        del.setAttribute('aria-label', `Apagar ${room.name}`);
        del.textContent = '×';
        del.onclick = () => this.showDelete(room);
        wrap.append(del);
      }
      listEl.append(wrap);
    }
    this.refreshInviteLine();
    this.updatePlayButton();
  }

  refreshInviteLine() {
    if (!this.invite || !this.inviteHandled) return;
    const room = this.list.find((r) => r.id === this.invite.id);
    $('inviteText').textContent = room
      ? `Você recebeu um convite para ${room.name}`
      : 'Essa sala não existe mais. Escolha outra abaixo.';
    $('inviteText').hidden = this.openPanelId !== null;
  }

  // The one room the Play button names: the invited room, else the last
  // room, else the first room. Never "some other spring".
  targetRoom() {
    if (this.invite && this.inviteHandled) {
      const invited = this.list.find((r) => r.id === this.invite.id);
      if (invited) return invited;
    }
    const last = readStoredRoom();
    if (last) {
      const lastRoom = this.list.find((r) => r.id === last.id);
      if (lastRoom) return lastRoom;
    }
    return this.list[0] || null;
  }

  updatePlayButton() {
    const button = $('play');
    const target = this.loaded ? this.targetRoom() : null;
    labelPlay(target?.place);
    document.querySelector('.intro').textContent = placeLine(target?.place);
    if (!target) {
      button.disabled = false;
      button.textContent = 'Jogar';
      return;
    }
    if (target.players >= target.places) {
      button.disabled = true;
      button.textContent = `${target.name} está cheia`;
    } else {
      button.disabled = false;
      button.textContent = `Jogar em ${target.name}`;
    }
  }

  enterRoom(roomId, code = null) {
    if (!this.requireName()) return false;
    if (!code && this.invite?.id === roomId) code = this.invite.code;
    $('roomMessage').textContent = '';
    const room = this.list.find((r) => r.id === roomId);
    if (room?.locked && !code) {
      const remembered = this.rememberedCode(roomId);
      if (remembered) code = remembered;
      else return this.showCodePrompt(room, 'Digite os 4 números para entrar.');
    }
    this.onEnter({ id: roomId, code: code || null });
    return true;
  }

  async enterFromForm() {
    if (!this.requireName()) return;
    if (!this.loaded) await this.fetchRooms();
    const target = this.targetRoom();
    if (!target) { // never into a room the button does not name
      $('roomMessage').textContent = 'Não consegui carregar as salas. Tentando de novo…';
      return;
    }
    if (target.players >= target.places) {
      $('roomMessage').textContent = `${target.name} está cheia. Escolha outra sala.`;
      return;
    }
    this.enterRoom(target.id);
  }

  // One panel at a time, in place of the list, the Play button and "New room".
  setPanel(id) {
    this.openPanelId = id;
    $('roomMessage').textContent = '';
    for (const key of Object.keys(PANELS)) $(PANELS[key]).hidden = key !== id;
    $('start').scrollTop = 0;
    $('play').hidden = id !== null;
    $('roomsSection').hidden = id !== null;
    $('inviteText').hidden = id !== null;
    $('join').classList.toggle('panel-open', id !== null);
  }

  showCodePrompt(room, message) {
    this.pendingRoom = room.id;
    $('codePromptText').textContent = `${room.name} tem um código.`;
    $('codeMessage').textContent = message || '';
    $('roomCode').value = '';
    this.setPanel('code');
    setTimeout(() => { $('roomCode').focus(); $('roomCode').select?.(); }, 0);
    return false;
  }

  submitCode() {
    if (!this.pendingRoom) return;
    const code = $('roomCode').value.trim();
    if (!DIGITS.test(code)) {
      $('codeMessage').textContent = 'O código tem 4 números.';
      $('roomCode').focus();
      $('roomCode').select?.();
      return;
    }
    const roomId = this.pendingRoom;
    const room = this.list.find((r) => r.id === roomId);
    this.pendingRoom = null;
    this.setPanel(null);
    if (room) this.enterRoom(room.id, code);
    else this.onEnter({ id: roomId, code });
  }

  // A join refused by the server: back on the start screen, say why, and
  // reopen the code prompt when the code itself was the problem.
  showJoinError({ code, seconds, room }) {
    $('error').hidden = true;
    const messages = {
      room: 'Essa sala não existe mais. Escolha outra.',
      full: 'Essa sala está cheia. Escolha outra.',
      code: 'Código errado. Tente de novo.',
      wait: seconds ? `Muitas tentativas. Espere ${seconds} segundos e tente de novo.` : 'Muitas tentativas. Espere um pouco e tente de novo.',
    };
    const text = messages[code] || 'Não deu para entrar nessa sala. Escolha outra.';
    if ((code === 'code' || code === 'wait') && room) {
      const target = this.list.find((r) => r.id === room) || { id: room, name: '' };
      this.showCodePrompt(target, text);
      if (!target.name) $('codePromptText').textContent = 'Esta sala tem um código.';
    } else {
      this.setPanel(null);
      $('roomMessage').textContent = text;
    }
  }

  setNewLocked(locked) {
    this.newLocked = locked;
    $('newRoomLocked').classList.toggle('selected', locked);
    $('newRoomOpen').classList.toggle('selected', !locked);
    $('newRoomLocked').setAttribute('aria-pressed', String(locked));
    $('newRoomOpen').setAttribute('aria-pressed', String(!locked));
    $('newRoomCodeWrap').hidden = !locked;
  }

  openNewRoom() {
    const suggestion = this.playerName() ? `Spring de ${this.playerName()}` : '';
    $('newRoomName').value = suggestion.slice(0, ROOM_NAME_MAX);
    $('newRoomMessage').textContent = '';
    $('newRoomCode').value = '';
    this.setNewLocked(false);
    this.season.reset();
    this.showSeason();
    this.setPanel('new');
    // Not into the name field: a keyboard would cover the choice of the season.
    setTimeout(() => $('newRoomSeason').querySelector('[aria-checked=true]').focus({ preventScroll: true }), 0);
  }

  showSeason() {
    $('newRoomAbout').textContent = placeLine(this.season.place);
    $('createRoom').textContent = copyFor(this.season.place).create;
  }

  async createRoom() {
    if (!this.requireName()) return;
    const name = $('newRoomName').value.trim().slice(0, ROOM_NAME_MAX);
    if (!name) {
      $('newRoomMessage').textContent = 'Dê um nome para a sala.';
      $('newRoomName').focus();
      return;
    }
    let code = null;
    if (this.newLocked) {
      code = $('newRoomCode').value.trim();
      if (!DIGITS.test(code)) {
        $('newRoomMessage').textContent = 'Escolha um código de 4 números.';
        $('newRoomCode').focus();
        return;
      }
    }
    if (this.creating) return; // a double tap makes one room
    this.creating = true;
    $('createRoom').disabled = true;
    try { await this.requestRoom(name, code, this.season.place); } finally {
      this.creating = false;
      $('createRoom').disabled = false;
    }
  }

  async requestRoom(name, code, place) {
    let response;
    try {
      response = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, code, ...(place !== 'spring' && { place }) }),
      });
    } catch {
      $('newRoomMessage').textContent = 'Não deu para criar a sala. Tente de novo.';
      return;
    }
    if (response.status === 201) {
      const data = await response.json().catch(() => ({}));
      this.setPanel(null);
      if (data.id) this.enterRoom(data.id, code);
      return;
    }
    if (response.status === 409) {
      $('newRoomMessage').textContent = 'Já existem 5 salas. Apague uma sala vazia para criar outra.';
      return;
    }
    if (response.status === 400) {
      $('newRoomMessage').textContent = 'Confira o nome e o código e tente de novo.';
      return;
    }
    $('newRoomMessage').textContent = 'Não deu para criar a sala. Tente de novo.';
  }

  showDelete(room) {
    this.deleteTarget = room;
    $('deleteText').textContent = `Apagar “${room.name}”? Todo o progresso dela vai sumir do jogo.`;
    $('deleteMessage').textContent = '';
    const remembered = room.locked ? this.rememberedCode(room.id) : null;
    $('deleteCodeWrap').hidden = !room.locked;
    $('deleteCode').value = remembered || '';
    this.setPanel('delete');
    setTimeout(() => (room.locked ? $('deleteCode') : $('deleteConfirmBtn')).focus(), 0);
  }

  async confirmDelete() {
    const room = this.deleteTarget;
    if (!room) return;
    const body = {};
    if (room.locked) {
      body.code = $('deleteCode').value.trim();
      if (!DIGITS.test(body.code)) {
        $('deleteMessage').textContent = 'O código tem 4 números.';
        $('deleteCode').focus();
        return;
      }
    }
    let response;
    try {
      response = await fetch(`/api/rooms/${encodeURIComponent(room.id)}/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch {
      $('deleteMessage').textContent = 'Não deu para apagar a sala. Tente de novo.';
      return;
    }
    if (response.ok) {
      this.deleteTarget = null;
      this.setPanel(null);
      await this.fetchRooms();
      return;
    }
    let detail = null;
    try { detail = await response.json(); } catch { /* keep the generic text */ }
    const messages = {
      busy: 'Ainda tem gente nessa sala. Só dá para apagar uma sala vazia.',
      code: 'Código errado. Tente de novo.',
      wait: 'Muitas tentativas. Espere um pouco e tente de novo.',
      room: 'Essa sala já foi apagada.',
    };
    $('deleteMessage').textContent = detail?.seconds !== undefined && response.status === 429
      ? `Muitas tentativas. Espere ${detail.seconds} segundos e tente de novo.`
      : messages[detail?.error] || 'Não deu para apagar a sala. Tente de novo.';
    // The list may have moved on: refresh at once for 'room' and 'busy'.
    if (detail?.error === 'room') {
      this.deleteTarget = null;
      this.setPanel(null);
      $('roomMessage').textContent = messages.room;
      await this.fetchRooms();
    } else if (detail?.error === 'busy') {
      await this.fetchRooms();
    }
  }

  openRoomSheet({ room, lan, players, onLeave }) {
    $('roomSheetTitle').textContent = room?.name || 'Sala';
    const body = $('roomSheetBody');
    body.replaceChildren();
    if (room?.code) body.append(el('p', null, `Código: ${room.code}`));
    body.append(el('p', null, `${players.length} ${players.length === 1 ? 'capivara' : 'capivaras'} aqui`));
    const list = document.createElement('ul');
    list.className = 'room-people';
    for (const player of players) {
      const item = document.createElement('li');
      item.textContent = player.name || '';
      list.append(item);
    }
    body.append(list);
    const link = room?.visitor ? null : inviteLink(room || {}, lan);
    if (room?.visitor) {
      body.append(el('p', null, 'Você está de visita. Só quem mora na sala pode convidar.'));
    } else if (!link) {
      body.append(el('p', null, 'O convite só funciona neste computador.'));
    } else {
      const whatsapp = document.createElement('a');
      whatsapp.id = 'roomWhatsApp';
      whatsapp.className = 'primary invite-button';
      whatsapp.href = `https://wa.me/?text=${encodeURIComponent(`Vem relaxar comigo no Capybara Springs! Sala: ${room?.name || 'a nossa'}. ${link}`)}`;
      whatsapp.target = '_blank';
      whatsapp.rel = 'noopener';
      whatsapp.textContent = 'Convidar pelo WhatsApp';
      body.append(whatsapp);
      const field = document.createElement('input');
      field.className = 'invite-link';
      field.readOnly = true;
      field.value = link;
      field.setAttribute('aria-label', 'Link do convite');
      body.append(field);
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'secondary';
      copy.textContent = 'Copiar link';
      copy.onclick = async () => {
        copy.textContent = (await copyText(link)) ? 'Copiado!' : 'Selecione o link acima e copie';
        setTimeout(() => { copy.textContent = 'Copiar link'; }, 2000);
      };
      body.append(copy);
    }
    const leave = document.createElement('button');
    leave.type = 'button';
    leave.className = 'secondary';
    leave.textContent = 'Sair da sala';
    leave.onclick = () => onLeave?.();
    body.append(leave);
    $('roomSheet').hidden = false;
    $('roomSheet').firstElementChild.scrollTop = 0;
    $('roomClose').focus({ preventScroll: true });
  }
}
