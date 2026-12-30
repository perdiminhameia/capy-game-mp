// The owner's page: refreshes every 5 s, draws bars and a small chart, and removes a room after a warning.
// Every value from the server goes in as text, never as HTML.
const $ = (id) => document.getElementById(id);
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);

function formatBytes(bytes) {
  if (!isNumber(bytes) || bytes < 0) return '—';
  if (bytes >= 1e9) return `${(bytes / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
  if (bytes >= 1e3) return `${(bytes / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} KB`;
  return `${bytes} bytes`;
}

function setMeter(valueId, fillId, valueText, ratio) {
  $(valueId).textContent = valueText;
  const fill = $(fillId);
  const pct = isNumber(ratio) ? Math.min(100, Math.max(0, ratio * 100)) : 0;
  fill.style.width = `${pct}%`;
  fill.className = `fill${pct >= 90 ? ' over' : pct >= 70 ? ' hot' : ''}`;
}

const monthName = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', month: 'long', year: 'numeric' });
function monthText(month) {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return '';
  return monthName.format(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 15)));
}

const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
const timeText = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
const fullText = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
function lastPlayedText(at) {
  if (!isNumber(at)) return 'Nunca jogaram';
  const date = new Date(at);
  const today = dayKey.format(new Date());
  const yesterday = dayKey.format(new Date(Date.now() - 86_400_000));
  if (dayKey.format(date) === today) return `Hoje às ${timeText.format(date)}`;
  if (dayKey.format(date) === yesterday) return `Ontem às ${timeText.format(date)}`;
  return fullText.format(date);
}

function renderSummary(warnings) {
  const summary = $('summary');
  if (Array.isArray(warnings) && warnings.length) {
    summary.textContent = warnings.join(' ');
    summary.className = 'summary warn';
  } else {
    summary.textContent = 'Tudo certo.';
    summary.className = 'summary ok';
  }
}

function renderMeters(game, usage) {
  if (game && isNumber(game.players) && isNumber(game.maxPlayers) && game.maxPlayers > 0) {
    setMeter('playersValue', 'playersFill', `${game.players} de ${game.maxPlayers} jogadores`, game.players / game.maxPlayers);
  } else {
    setMeter('playersValue', 'playersFill', '—', null);
  }
  if (usage && isNumber(usage.cpu)) {
    setMeter('cpuValue', 'cpuFill', `${Math.round(usage.cpu * 100)}%`, usage.cpu);
  } else {
    setMeter('cpuValue', 'cpuFill', '—', null);
  }
  const memory = usage?.memory;
  if (memory && isNumber(memory.used) && isNumber(memory.total) && memory.total > 0) {
    setMeter('memoryValue', 'memoryFill', `${formatBytes(memory.used)} de ${formatBytes(memory.total)}`, memory.used / memory.total);
  } else {
    setMeter('memoryValue', 'memoryFill', '—', null);
  }
  const disk = usage?.disk;
  if (disk && isNumber(disk.used) && isNumber(disk.total) && disk.total > 0) {
    setMeter('diskValue', 'diskFill', `${formatBytes(disk.used)} de ${formatBytes(disk.total)}`, disk.used / disk.total);
  } else {
    setMeter('diskValue', 'diskFill', '—', null);
  }
  const traffic = usage?.traffic;
  if (traffic && isNumber(traffic.bytes) && isNumber(traffic.limit) && traffic.limit > 0) {
    const month = monthText(traffic.month);
    setMeter('trafficValue', 'trafficFill',
      `${formatBytes(traffic.bytes)} de ${formatBytes(traffic.limit)}${month ? ` (${month})` : ''}`,
      traffic.bytes / traffic.limit);
  } else {
    setMeter('trafficValue', 'trafficFill', '—', null);
  }
}

// One SVG built with the DOM, from numbers only.
function renderChart(usage) {
  const svg = $('chart');
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  const history = Array.isArray(usage?.history)
    ? usage.history.filter((entry) => entry && isNumber(entry.players) && isNumber(entry.at))
    : [];
  $('chartEmpty').hidden = history.length > 0;
  if (!history.length) return;
  const width = 320;
  const height = 120;
  const pad = 10;
  const max = Math.max(1, ...history.map((entry) => entry.players));
  const point = (i) => {
    const x = history.length === 1 ? width / 2 : pad + (i / (history.length - 1)) * (width - pad * 2);
    const y = height - pad - (history[i].players / max) * (height - pad * 2);
    return [x, y];
  };
  const make = (tag, attrs) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    svg.appendChild(node);
    return node;
  };
  make('line', { x1: pad, y1: height - pad, x2: width - pad, y2: height - pad, class: 'base' });
  if (history.length === 1) {
    const [x, y] = point(0);
    make('circle', { cx: x, cy: y, r: 4, class: 'dot' });
    return;
  }
  const points = history.map((_, i) => point(i).map((v) => Math.round(v * 10) / 10).join(',')).join(' ');
  make('polygon', {
    points: `${pad},${height - pad} ${points} ${width - pad},${height - pad}`,
    class: 'area',
  });
  make('polyline', { points, class: 'line' });
}

// How many different phones and addresses played: today, and the two weeks before.
function renderDays(usage) {
  const days = Array.isArray(usage?.days)
    ? usage.days.filter((entry) => entry && /^\d{4}-\d{2}-\d{2}$/.test(entry.day) && isNumber(entry.phones) && isNumber(entry.addresses))
    : [];
  const now = days.find((entry) => entry.day === usage.today);
  $('phonesToday').textContent = usage?.today ? String(now?.phones ?? 0) : '—';
  $('addressesToday').textContent = usage?.today ? String(now?.addresses ?? 0) : '—';
  const before = days.filter((entry) => entry !== now).slice(-14).reverse();
  $('days').hidden = !before.length;
  $('daysBody').replaceChildren(...before.map((entry) => {
    const row = document.createElement('tr');
    const [, month, day] = entry.day.split('-');
    for (const text of [`${day}/${month}`, entry.phones, entry.addresses]) {
      const cell = document.createElement('td');
      cell.textContent = String(text);
      row.append(cell);
    }
    return row;
  }));
}

// The confirmation that is open, keyed by the room's ref and the place its row had when it opened: a refresh
// rebuilds the list, but the open confirmation and its row stay where they are.
let pendingConfirm = null;

function roomMetaText(room) {
  const players = isNumber(room.players) ? room.players : 0;
  const place = { spring: 'Primavera · ', summer: 'Verão · ', autumn: 'Outono · ' }[room.place] ?? '';
  return `${place}${players} ${players === 1 ? 'jogador' : 'jogadores'} · ${lastPlayedText(room.lastPlayedAt)}`;
}

function buildRoomItem(list, room, open) {
  const item = document.createElement('li');
  item.className = 'room';
  item.dataset.ref = room.ref;
  const top = document.createElement('div');
  top.className = 'room-top';
  const name = document.createElement('span');
  name.className = 'room-name';
  name.textContent = room.name;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'remove';
  button.textContent = 'Remover';
  top.append(name, button);
  const meta = document.createElement('p');
  meta.className = 'room-meta';
  meta.textContent = roomMetaText(room);
  item.append(top, meta);

  const confirm = document.createElement('div');
  confirm.className = 'confirm';
  confirm.hidden = !open;
  const warning = document.createElement('p');
  warning.textContent = `Remover "${room.name}" mesmo? O progresso será perdido.`;
  const row = document.createElement('div');
  row.className = 'confirm-row';
  const yes = document.createElement('button');
  yes.type = 'button';
  yes.className = 'confirm-yes';
  yes.textContent = 'Confirmar';
  const no = document.createElement('button');
  no.type = 'button';
  no.className = 'confirm-no';
  no.textContent = 'Cancelar';
  row.append(yes, no);
  confirm.append(warning, row);
  item.appendChild(confirm);

  button.addEventListener('click', () => {
    // Only one confirmation is open at a time: opening this one closes any other, right away.
    for (const other of list.querySelectorAll('.room')) {
      if (other === item) continue;
      const otherConfirm = other.querySelector('.confirm');
      const otherButton = other.querySelector('.remove');
      if (otherConfirm) otherConfirm.hidden = true;
      if (otherButton) otherButton.hidden = false;
    }
    pendingConfirm = { ref: room.ref, index: [...list.children].indexOf(item) };
    confirm.hidden = false;
    button.hidden = true;
  });
  no.addEventListener('click', () => {
    if (pendingConfirm?.ref === room.ref) pendingConfirm = null; // cancelling one never closes another
    confirm.hidden = true;
    button.hidden = false;
  });
  yes.addEventListener('click', async () => {
    yes.disabled = true;
    no.disabled = true;
    try {
      const res = await fetch('/admin/api/remove', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: room.ref }),
      });
      if (!res.ok) throw new Error('remove');
      if (pendingConfirm?.ref === room.ref) pendingConfirm = null;
      item.remove();
      const message = $('roomMessage');
      message.textContent = 'Sala removida.';
      message.className = 'room-message ok';
      void refresh();
    } catch {
      const message = $('roomMessage');
      message.textContent = 'Não consegui remover a sala. Tente de novo.';
      message.className = 'room-message';
      yes.disabled = false;
      no.disabled = false;
    }
  });
  return item;
}

function renderRooms(data) {
  const list = $('rooms');
  const rooms = Array.isArray(data.rooms) ? data.rooms : [];
  $('roomsEmpty').hidden = rooms.length > 0;
  const pending = pendingConfirm && rooms.some((room) => room && room.ref === pendingConfirm.ref) ? pendingConfirm : null;
  if (!pending) pendingConfirm = null; // the room is gone: the confirmation closes
  const kept = pending
    ? [...list.querySelectorAll('li.room')].find((item) => item.dataset.ref === pending.ref)
    : null;
  const built = rooms
    .filter((room) => room && typeof room.name === 'string' && typeof room.ref === 'string' && room.ref !== pending?.ref)
    .map((room) => buildRoomItem(list, room, false));
  while (list.firstChild) list.removeChild(list.firstChild);
  for (const item of built) list.appendChild(item);
  if (kept) {
    // the open confirmation's row stays where it was, but its text follows the refresh
    const room = rooms.find((candidate) => candidate && candidate.ref === pending.ref);
    if (room) {
      const name = kept.querySelector('.room-name');
      const meta = kept.querySelector('.room-meta');
      if (name && typeof room.name === 'string') name.textContent = room.name;
      if (meta) meta.textContent = roomMetaText(room);
    }
    list.insertBefore(kept, list.children[Math.min(pending.index, list.children.length)] ?? null);
  } else if (pending) {
    const room = rooms.find((candidate) => candidate && candidate.ref === pending.ref);
    if (room) list.appendChild(buildRoomItem(list, room, true));
  }
}

function render(data) {
  renderSummary(data?.usage?.warnings);
  renderMeters(data?.game, data?.usage);
  renderChart(data?.usage);
  renderDays(data?.usage);
  renderRooms(data);
}

async function refresh() {
  try {
    const res = await fetch('/admin/api/status', { cache: 'no-store' });
    if (!res.ok) throw new Error('status');
    render(await res.json());
    $('stale').hidden = true;
    $('updated').textContent = 'Atualizado agora.';
  } catch {
    // A failed refresh says so and keeps the last values, marked as old: no "Atualizado agora." beside them.
    $('stale').hidden = false;
    $('updated').textContent = '';
  }
}

refresh();
setInterval(refresh, 5000);
