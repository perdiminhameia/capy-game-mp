import { UPGRADES, UNLOCKS, STATIONS, playerCapacity } from '/shared/config.js';
import { icon } from './icons.js';
const $ = id => document.getElementById(id);

export class HUD {
  constructor(send, audio) {
    this.send = send;
    this.audio = audio;
    this.amount = 0;
    this.step = 0;
    this.guideDone = localStorage.getItem('guideDone') === '1';
    this.guideInitialized = false;
    this.served = false;
    this.collected = false;
    this.names = new Map();
    this.upgradeRows = new Map();
    $('mute').innerHTML = icon(audio.muted ? 'mute' : 'sound');
    $('mute').onclick = () => { $('mute').innerHTML = icon(audio.toggle() ? 'mute' : 'sound'); };
    $('upgrades').innerHTML = icon('upgrade') + '<i id="badge" hidden></i>';
    $('emote').innerHTML = icon('emote');
    $('upgrades').onclick = () => { $('sheet').hidden = false; };
    $('close').onclick = () => { $('sheet').hidden = true; };
    $('sheet').onclick = e => { if (e.target === $('sheet')) $('sheet').hidden = true; };
    $('emote').onclick = () => { $('emotes').hidden = !$('emotes').hidden; };
    for (const k of ['heart', 'wave', 'laugh']) {
      const button = document.createElement('button');
      button.setAttribute('aria-label', k);
      button.innerHTML = icon(k);
      button.onclick = () => { send({ t: 'emote', k }); $('emotes').hidden = true; };
      $('emotes').append(button);
    }
    $('drop').onclick = () => {
      if (this.confirm) {
        send({ t: 'drop' });
        this.confirm = false;
        $('drop').textContent = 'Empty hands';
      } else {
        this.confirm = true;
        $('drop').textContent = 'Tap to confirm';
        setTimeout(() => { this.confirm = false; $('drop').textContent = 'Empty hands'; }, 3000);
      }
    };
    $('keep').onclick = () => { $('celebration').hidden = true; };
    this.createUpgradeRows();
  }
  createUpgradeRows() {
    for (const [id, upgrade] of Object.entries(UPGRADES)) {
      const row = document.createElement('div');
      row.className = 'upgrade';
      const symbol = document.createElement('div');
      symbol.className = 'upgrade-icon';
      symbol.innerHTML = icon(id);
      const info = document.createElement('div');
      info.className = 'upgrade-info';
      const title = document.createElement('b');
      title.textContent = upgrade.name;
      const about = document.createElement('p');
      about.textContent = upgrade.about;
      const dots = document.createElement('div');
      dots.className = 'dots';
      info.append(title, about, dots);
      const button = document.createElement('button');
      button.className = 'buy';
      button.onclick = () => this.send({ t: 'buy', id });
      row.append(symbol, info, button);
      $('upgradeList').append(row);
      this.upgradeRows.set(id, { button, dots, level: -1, price: null });
    }
  }
  toast(text) {
    $('toast').textContent = text;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 3500);
  }
  events(events) {
    for (const event of events) {
      if (event.e === 'serve') this.served = true;
      if (event.e === 'collect') this.collected = true;
      if (event.e === 'done' && localStorage.getItem('celebrated') !== '1') {
        localStorage.setItem('celebrated', '1');
        $('celebration').hidden = false;
      }
      const message = {
        unlock: `Unlocked: ${UNLOCKS[event.id]?.name || event.id}`,
        upgrade: `Upgraded: ${UPGRADES[event.id]?.name || event.id}`,
        join: `${event.name} joined`,
        leave: `${event.name} left`,
      }[event.e];
      if (message) this.toast(message);
    }
  }
  update(S, pid, world, dt, moved) {
    const player = S.players[pid];
    if (!player) return;
    this.amount += (S.wallet - this.amount) * Math.min(1, dt * 6);
    $('wallet').textContent = Math.round(this.amount).toLocaleString();
    $('carry').hidden = !player.carry.length;
    $('carryText').textContent = `${player.carry.length}/${playerCapacity(S)}`;
    let affordable = false;
    for (const [id, upgrade] of Object.entries(UPGRADES)) {
      const level = S.upgrades[id] || 0;
      const price = upgrade.costs[level];
      const row = this.upgradeRows.get(id);
      if (price !== undefined && price <= S.wallet) affordable = true;
      if (row.level !== level) {
        row.level = level;
        row.dots.textContent = '●'.repeat(level) + '○'.repeat(upgrade.costs.length - level);
        row.button.replaceChildren();
        if (price === undefined) row.button.textContent = 'MAX';
        else {
          const coin = document.createElement('span');
          coin.className = 'price-coin';
          coin.setAttribute('aria-label', 'coins');
          coin.innerHTML = icon('coin');
          row.button.append(coin, document.createTextNode(String(price)));
        }
      }
      row.button.disabled = price === undefined || price > S.wallet;
    }
    $('badge').hidden = !affordable;
    this.updateGuide(S, player, world, moved);
    this.updateNames(S, pid, world);
  }
  updateGuide(S, player, world, moved) {
    if (!this.guideInitialized) {
      this.guideInitialized = true;
      if (Object.values(S.unlocked).some(Boolean)) {
        this.guideDone = true;
        localStorage.setItem('guideDone', '1');
      }
    }
    if (!this.guideDone) {
      if (this.step === 0 && moved) this.step = 1;
      if (this.step === 1 && player.carry.length) this.step = 2;
      if (this.step === 2 && this.served) this.step = 3;
      if (this.step === 3 && this.collected) this.step = 4;
      if (this.step === 4 && S.unlocked.tree2) {
        this.guideDone = true;
        localStorage.setItem('guideDone', '1');
      }
    }
    $('guide').hidden = this.guideDone;
    const target = this.guideDone ? null : [null, STATIONS.tree1, STATIONS.poolA, STATIONS.poolA.pile, UNLOCKS.tree2.pad][this.step];
    $('guideText').textContent = ['Drag anywhere to walk', 'Pick oranges from the tree', 'Bring oranges to a guest', 'Collect the coins', 'Stand on a pad to unlock'][this.step];
    $('guideArrow').hidden = !target;
    if (target) this.positionArrow($('guideArrow'), world.screenOf(target.x, 0, target.z), true);
  }
  positionArrow(element, point, guide) {
    const margin = 30;
    const onScreen = point.visible && point.x >= margin && point.x <= innerWidth - margin && point.y >= margin && point.y <= innerHeight - margin;
    const x = Math.max(margin, Math.min(innerWidth - margin, point.x));
    const y = Math.max(margin + 45, Math.min(innerHeight - margin - 45, point.y));
    element.style.left = x + 'px';
    element.style.top = (guide && onScreen ? y - 35 : y) + 'px';
    const angle = onScreen && guide ? 90 : Math.atan2(point.y - innerHeight / 2, point.x - innerWidth / 2) * 180 / Math.PI;
    const arrow = guide ? element : element.firstElementChild;
    arrow.style.transform = `rotate(${angle}deg)`;
    if (guide) element.classList.toggle('on-screen', onScreen);
  }
  updateNames(S, pid, world) {
    const active = new Set();
    for (const [id, other] of Object.entries(S.players)) {
      if (id === pid) continue;
      const point = world.screenOf(other.x, 1, other.z);
      const visible = point.visible && point.x > 20 && point.x < innerWidth - 20 && point.y > 20 && point.y < innerHeight - 20;
      if (visible) continue;
      active.add(id);
      let element = this.names.get(id);
      if (!element) {
        element = document.createElement('div');
        element.className = 'player-arrow';
        const arrow = document.createElement('span');
        arrow.className = 'direction';
        arrow.textContent = '➜';
        const name = document.createElement('span');
        element.append(arrow, name);
        $('names').append(element);
        this.names.set(id, element);
      }
      element.lastElementChild.textContent = other.name;
      this.positionArrow(element, point, false);
    }
    for (const [id, element] of this.names) if (!active.has(id)) { element.remove(); this.names.delete(id); }
  }
}
