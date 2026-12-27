import { ROOM_NAME_MAX } from '/shared/config.js';
import { icon } from './icons.js';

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

export class Rooms {
  constructor({ onEnter }) {
    this.onEnter = onEnter;
    this.list = [];
    this.loaded = false;
    this.pendingRoom = null;
    this.deleteTarget = null;
    this.newLocked = false;
    const params = new URLSearchParams(location.search);
    this.invite = params.has('room') ? { id: params.get('room'), code: params.get('code') || null } : null;
    if (this.invite) this.inviteHandled = false;

    $('newRoom').onclick = () => this.openNewRoom();
    $('newRoomCancel').onclick = () => { $('newRoomPanel').hidden = true; };
    $('newRoomOpen').onclick = () => this.setNewLocked(false);
    $('newRoomLocked').onclick = () => this.setNewLocked(true);
    $('createRoom').onclick = () => this.createRoom();
    $('codeEnter').onclick = () => this.submitCode();
    $('codeCancel').onclick = () => { $('codePrompt').hidden = true; this.pendingRoom = null; };
    $('inviteEnter').onclick = () => { if (this.invite) this.enterRoom(this.invite.id, this.invite.code); };
    $('deleteConfirmBtn').onclick = () => this.confirmDelete();
    $('deleteCancel').onclick = () => { $('deleteConfirm').hidden = true; this.deleteTarget = null; };
    $('roomClose').onclick = () => { $('roomSheet').hidden = true; };
    $('roomSheet').onclick = (e) => { if (e.target === $('roomSheet')) $('roomSheet').hidden = true; };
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

  playerName() {
    return ($('name').value || '').trim() || (localStorage.getItem('name') || '').trim();
  }

  requireName() {
    if (this.playerName()) return true;
    $('roomMessage').textContent = 'Please enter your name first.';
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
      if (!this.loaded) $('roomMessage').textContent = 'Couldn\'t load the rooms. Trying again…';
      return;
    }
    this.list = Array.isArray(data.rooms) ? data.rooms : [];
    this.loaded = true;
    this.render();
    if (this.invite && !this.inviteHandled) {
      this.inviteHandled = true;
      this.showInvite();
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
      row.setAttribute('aria-label', room.name);
      const name = el('span', 'room-name', room.name);
      row.append(name);
      if (room.locked) {
        const lock = el('span', 'room-lock');
        lock.innerHTML = icon('lock');
        row.append(lock);
      }
      row.append(el('span', 'room-count', `${room.players} of ${room.places}`));
      if (full) row.append(el('span', 'room-full', 'Full'));
      if (last && last.id === room.id) row.append(el('span', 'room-last', 'Last room'));
      if (!full) row.onclick = () => this.enterRoom(room.id);
      wrap.append(row);
      if (room.players === 0 && !room.first) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'room-delete';
        del.setAttribute('aria-label', `Delete ${room.name}`);
        del.textContent = '×';
        del.onclick = () => this.showDelete(room);
        wrap.append(del);
      }
      listEl.append(wrap);
    }
  }

  showInvite() {
    const room = this.list.find((r) => r.id === this.invite.id);
    try { history.replaceState(null, '', location.pathname); } catch { /* address bar stays, harmless */ }
    if (!room) {
      $('inviteText').textContent = 'That room is gone. Pick a room below instead.';
      $('inviteEnter').hidden = true;
      $('invite').hidden = false;
      return;
    }
    $('inviteText').textContent = `You're invited to ${room.name}`;
    $('inviteEnter').hidden = false;
    $('inviteEnter').textContent = 'Enter';
    $('inviteEnter').disabled = room.players >= room.places;
    $('invite').hidden = false;
  }

  enterRoom(roomId, code = null) {
    if (!this.requireName()) return false;
    const room = this.list.find((r) => r.id === roomId);
    if (room?.locked && !code) {
      const remembered = this.rememberedCode(roomId);
      if (remembered) code = remembered;
      else return this.showCodePrompt(room, 'Enter the 4-digit code to join.');
    }
    this.onEnter({ id: roomId, code: code || null });
    return true;
  }

  enterDefault() {
    if (!this.requireName()) return false;
    const last = readStoredRoom();
    const lastRoom = last ? this.list.find((r) => r.id === last.id && r.players < r.places) : null;
    if (lastRoom) return this.enterRoom(lastRoom.id);
    const first = this.list.find((r) => r.players < r.places);
    if (first) return this.enterRoom(first.id);
    if (this.loaded) {
      $('roomMessage').textContent = 'All rooms are full. Try again in a moment.';
      return false;
    }
    this.onEnter({ id: null, code: null });
    return true;
  }

  async enterFromForm() {
    if (!this.requireName()) return;
    if (!this.loaded) await this.fetchRooms();
    this.enterDefault();
  }

  showCodePrompt(room, message) {
    this.pendingRoom = room.id;
    $('codePromptText').textContent = `Room ${room.name} is locked.`;
    $('codeMessage').textContent = message || '';
    $('roomCode').value = '';
    $('codePrompt').hidden = false;
    setTimeout(() => { $('roomCode').focus(); $('roomCode').select?.(); }, 0);
    return false;
  }

  submitCode() {
    if (!this.pendingRoom) return;
    const code = $('roomCode').value.trim();
    if (!DIGITS.test(code)) {
      $('codeMessage').textContent = 'Enter the 4-digit code.';
      $('roomCode').focus();
      $('roomCode').select?.();
      return;
    }
    const roomId = this.pendingRoom;
    const room = this.list.find((r) => r.id === roomId);
    this.pendingRoom = null;
    $('codePrompt').hidden = true;
    if (room) this.enterRoom(room.id, code);
    else this.onEnter({ id: roomId, code });
  }

  // A join refused by the server: back on the start screen, say why, and
  // reopen the code prompt when the code itself was the problem.
  showJoinError({ code, seconds, room }) {
    $('error').hidden = true;
    const messages = {
      room: 'That room is gone. Pick another room.',
      full: 'That room is full. Pick another room.',
      code: 'That code didn\'t work. Try again.',
      wait: `Too many tries. Wait ${seconds ?? ''} seconds and try again.`.replace('  seconds', ' seconds'),
    };
    const text = messages[code] || 'Couldn\'t join that room. Pick another room.';
    $('roomMessage').textContent = text;
    if ((code === 'code' || code === 'wait') && room) {
      const target = this.list.find((r) => r.id === room) || { id: room, name: '' };
      this.showCodePrompt(target, text);
      if (!target.name) $('codePromptText').textContent = 'This room is locked.';
    } else {
      $('codePrompt').hidden = true;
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
    const suggestion = this.playerName() ? `${this.playerName()}'s spring` : '';
    $('newRoomName').value = suggestion.slice(0, ROOM_NAME_MAX);
    $('newRoomMessage').textContent = '';
    $('newRoomCode').value = '';
    this.setNewLocked(false);
    $('newRoomPanel').hidden = false;
    setTimeout(() => $('newRoomName').focus(), 0);
  }

  async createRoom() {
    if (!this.requireName()) return;
    const name = $('newRoomName').value.trim().slice(0, ROOM_NAME_MAX);
    if (!name) {
      $('newRoomMessage').textContent = 'Give your room a name first.';
      $('newRoomName').focus();
      return;
    }
    let code = null;
    if (this.newLocked) {
      code = $('newRoomCode').value.trim();
      if (!DIGITS.test(code)) {
        $('newRoomMessage').textContent = 'Locked rooms need a 4-digit code.';
        $('newRoomCode').focus();
        return;
      }
    }
    let response;
    try {
      response = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, code }),
      });
    } catch {
      $('newRoomMessage').textContent = 'Couldn\'t make the room. Try again.';
      return;
    }
    if (response.status === 201) {
      const data = await response.json().catch(() => ({}));
      $('newRoomPanel').hidden = true;
      if (data.id) this.enterRoom(data.id, code);
      return;
    }
    if (response.status === 409) {
      $('newRoomMessage').textContent = 'All rooms are in use. Delete an empty room first to make a new one.';
      return;
    }
    if (response.status === 400) {
      $('newRoomMessage').textContent = 'Check the room name and code, then try again.';
      return;
    }
    $('newRoomMessage').textContent = 'Couldn\'t make the room. Try again.';
  }

  showDelete(room) {
    this.deleteTarget = room;
    $('deleteText').textContent = `Delete “${room.name}”? Its progress will be gone from the game.`;
    $('deleteMessage').textContent = '';
    const remembered = room.locked ? this.rememberedCode(room.id) : null;
    $('deleteCodeWrap').hidden = !room.locked;
    $('deleteCode').value = remembered || '';
    $('deleteConfirm').hidden = false;
    setTimeout(() => (room.locked ? $('deleteCode') : $('deleteConfirmBtn')).focus(), 0);
  }

  async confirmDelete() {
    const room = this.deleteTarget;
    if (!room) return;
    const body = {};
    if (room.locked) body.code = $('deleteCode').value.trim() || this.rememberedCode(room.id) || '';
    let response;
    try {
      response = await fetch(`/api/rooms/${encodeURIComponent(room.id)}/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch {
      $('deleteMessage').textContent = 'Couldn\'t delete the room. Try again.';
      return;
    }
    if (response.ok) {
      this.deleteTarget = null;
      $('deleteConfirm').hidden = true;
      await this.fetchRooms();
      return;
    }
    const messages = {
      busy: 'That room isn\'t empty, so it can\'t be deleted yet.',
      code: 'That code didn\'t work. Try again.',
      wait: 'Too many tries. Wait a moment and try again.',
      room: 'That room is already gone.',
    };
    let detail = null;
    try { detail = await response.json(); } catch { /* keep the generic text */ }
    $('deleteMessage').textContent = detail?.seconds !== undefined && response.status === 429
      ? `Too many tries. Wait ${detail.seconds} seconds and try again.`
      : messages[detail?.error] || 'Couldn\'t delete the room. Try again.';
  }

  openRoomSheet({ room, lan, players, onLeave }) {
    const body = $('roomSheetBody');
    body.replaceChildren();
    if (room?.name) body.append(el('h3', null, room.name));
    if (room?.code) body.append(el('p', null, `Code: ${room.code}`));
    const here = el('p', null, `${players.length} ${players.length === 1 ? 'capybara' : 'capybaras'} here`);
    body.append(here);
    const list = document.createElement('ul');
    list.className = 'room-people';
    for (const player of players) {
      const item = document.createElement('li');
      item.textContent = player.name || '';
      list.append(item);
    }
    body.append(list);
    const link = inviteLink(room || {}, lan);
    if (!link) {
      body.append(el('p', null, 'The invite link only works on this computer.'));
    } else {
      const whatsapp = document.createElement('a');
      whatsapp.id = 'roomWhatsApp';
      whatsapp.className = 'primary invite-button';
      whatsapp.href = `https://wa.me/?text=${encodeURIComponent(`Come soak at ${room?.name || 'our spring'} on Capybara Springs: ${link}`)}`;
      whatsapp.target = '_blank';
      whatsapp.rel = 'noopener';
      whatsapp.textContent = 'Invite with WhatsApp';
      body.append(whatsapp);
      const field = document.createElement('input');
      field.className = 'invite-link';
      field.readOnly = true;
      field.value = link;
      field.setAttribute('aria-label', 'Invite link');
      body.append(field);
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'secondary';
      copy.textContent = 'Copy';
      copy.onclick = async () => {
        copy.textContent = (await copyText(link)) ? 'Copied!' : 'Select the link and copy it';
        setTimeout(() => { copy.textContent = 'Copy'; }, 2000);
      };
      body.append(copy);
    }
    const leave = document.createElement('button');
    leave.type = 'button';
    leave.className = 'danger';
    leave.textContent = 'Leave room';
    leave.onclick = () => onLeave?.();
    body.append(leave);
    $('roomSheet').hidden = false;
  }
}
