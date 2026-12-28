import { UPGRADES, UNLOCKS, STATIONS, handsStuck, playerCapacity } from '/shared/config.js';
import { distanceTo } from '/shared/move.js';
import { JOBS } from '/shared/wardrobe.js';
import { icon } from './icons.js';
const $ = id => document.getElementById(id);
const STUCK_AFTER = 5;      // seconds without a taker for full hands before the guide points at the compost basket

export class HUD {
  constructor(send, audio) {
    this.send = send;
    this.audio = audio;
    this.amount = 0;
    this.step = 0;
    this.guideDone = localStorage.getItem('guideDone') === '1';
    this.guideInitialized = false;
    this.stuckFor = 0;
    this.served = false;
    this.collected = false;
    this.names = new Map();
    this.upgradeRows = new Map();
    this.roomId = 'first';
    $('room').innerHTML = icon('room');
    $('mute').innerHTML = icon(audio.muted ? 'mute' : 'sound');
    $('mute').onclick = () => { $('mute').innerHTML = icon(audio.toggle() ? 'mute' : 'sound'); };
    $('upgrades').innerHTML = icon('upgrade') + '<span>Melhorias</span>';
    this.upgradesSeen = localStorage.getItem('upgradesSeen') === '1';
    $('emote').innerHTML = icon('emote');
    $('closetIcon').innerHTML = icon('hanger');
    for (const id of ['shellIcon', 'closetShellIcon']) $(id).innerHTML = icon('shell');
    $('paws').innerHTML = icon('paw').repeat(JOBS);
    $('upgrades').onclick = () => {
      $('sheet').hidden = false;
      this.upgradesSeen = true;
      localStorage.setItem('upgradesSeen', '1');
    };
    $('close').onclick = () => { $('sheet').hidden = true; };
    $('sheet').onclick = e => { if (e.target === $('sheet')) $('sheet').hidden = true; };
    $('emote').onclick = () => { $('emotes').hidden = !$('emotes').hidden; };
    for (const [k, name] of [['heart', 'Coração'], ['wave', 'Oi'], ['laugh', 'Risada']]) {
      const button = document.createElement('button');
      button.setAttribute('aria-label', name);
      button.innerHTML = icon(k);
      button.onclick = () => { send({ t: 'emote', k }); $('emotes').hidden = true; };
      $('emotes').append(button);
    }
    $('toss').onclick = () => send({ t: 'drop' });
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
  showShells(n) { $('shells').textContent = n.toLocaleString('pt-BR'); }
  // Paid: beside the shells, and once per phone until the wardrobe was opened, where they can be spent.
  paid(amount) {
    const pop = $('shellsPop'), news = localStorage.getItem('closetSeen') !== '1';
    pop.textContent = news ? `+${amount} conchinhas! Toque no cabide e veja as roupas` : `+${amount} conchinhas`;
    pop.hidden = true;
    void pop.offsetWidth; // starts its animation again
    pop.hidden = false;
    $('closet').classList.toggle('news', news);
    clearTimeout(this.popTimer);
    this.popTimer = setTimeout(() => { pop.hidden = true; $('closet').classList.remove('news'); }, news ? 7000 : 2600);
  }
  setRoom(id) { if (id) this.roomId = id; }
  toast(text) {
    $('toast').textContent = text;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 3500);
  }
  events(events, pid) {
    for (const event of events) {
      if (event.e === 'shells' && event.pids?.includes(pid)) this.paid(event.amount);
      if (event.e === 'serve') this.served = true;
      if (event.e === 'collect') this.collected = true;
      const celebratedKey = this.roomId && this.roomId !== 'first' ? `celebrated:${this.roomId}` : 'celebrated';
      if (event.e === 'done' && localStorage.getItem(celebratedKey) !== '1') {
        localStorage.setItem(celebratedKey, '1');
        $('celebration').hidden = false;
      }
      const message = {
        unlock: `Novidade: ${UNLOCKS[event.id]?.name || event.id}`,
        upgrade: `Melhorou: ${UPGRADES[event.id]?.name || event.id}`,
        join: `${event.name} chegou`,
        leave: `${event.name} saiu`,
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
    const jobs = Math.min(JOBS, player.jobs || 0);
    if (jobs !== this.jobs) {
      this.jobs = jobs;
      [...$('paws').children].forEach((paw, i) => paw.classList.toggle('on', i < jobs));
      $('closet').classList.toggle('ready', jobs === JOBS);
      $('closet').setAttribute('aria-label', `Guarda-roupa. ${jobs === JOBS ? 'Pronto para receber conchinhas' : `${jobs} de ${JOBS} tarefas`}`);
    }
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
        if (price === undefined) row.button.textContent = 'MÁX.';
        else {
          const coin = document.createElement('span');
          coin.className = 'price-coin';
          coin.setAttribute('aria-label', 'moedas');
          coin.innerHTML = icon('coin');
          row.button.append(coin, document.createTextNode(String(price)));
        }
      }
      row.button.disabled = price === undefined || price > S.wallet;
    }
    $('upgrades').classList.toggle('ready', affordable);
    this.affordable = affordable;
    this.updateCompost(S, player, world, dt);
    this.updateGuide(S, player, world, moved);
    this.updateNames(S, pid, world);
  }
  // Next to the compost basket: a button that hides neither the basket nor anybody beside it: in front of them, or on a
  // sideways phone, where that space is missing, in the free part of the bottom row. Only the tap throws things away.
  updateCompost(S, player, world, dt) {
    const { x, z, reach } = STATIONS.compost, n = player.carry.length;
    const there = n > 0 && distanceTo('compost', player.x, player.z) <= reach;
    // Guests and machines change their mind all the time: only a lasting dead end counts.
    this.stuckFor = handsStuck(S, player) ? this.stuckFor + dt : 0;
    this.stuck = this.stuckFor > STUCK_AFTER && !there;
    const button = $('toss');
    button.hidden = !there;
    if (!there) return;
    const label = `Jogar fora ${n} ${n === 1 ? 'item' : 'itens'}`;
    if (button.textContent !== label) button.textContent = label;
    const at = world.screenOf(x, 0, z + 1.8), half = button.offsetWidth / 2 + 12, sideways = innerWidth > innerHeight;
    const free = ($('carry').getBoundingClientRect().right + $('emote').getBoundingClientRect().left) / 2;
    button.style.left = (sideways ? free : Math.max(half, Math.min(innerWidth - half, at.x))) + 'px';
    button.style.top = (sideways ? innerHeight - 68 : Math.max(130, Math.min(innerHeight - 135, at.y))) + 'px';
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
    // Once per phone, after the first steps: where to spend the coins.
    const shop = this.guideDone && !this.stuck && this.affordable && !this.upgradesSeen;
    $('guide').hidden = this.guideDone && !this.stuck && !shop;
    const target = this.stuck ? STATIONS.compost : this.guideDone ? null : [null, STATIONS.tree1, STATIONS.poolA, STATIONS.poolA.pile, UNLOCKS.tree2.pad][this.step];
    $('guideText').textContent = shop ? 'Você já pode comprar uma melhoria!' : this.stuck ? 'Ninguém quer isso? Jogue fora na composteira' : ['Arraste o dedo para andar', 'Pegue laranjas na árvore', 'Leve laranjas a um cliente', 'Pegue as moedas', 'Pare no quadrado para comprar'][this.step];
    $('guideArrow').hidden = !target && !shop;
    if (shop) this.pointAtUpgrades($('guideArrow'));
    if (target) this.positionArrow($('guideArrow'), world.screenOf(target.x, 0, target.z), true);
  }
  pointAtUpgrades(arrow) {
    const box = $('upgrades').getBoundingClientRect();
    arrow.style.left = box.left + box.width / 2 - arrow.offsetWidth / 2 + 'px';
    arrow.style.top = box.top - 46 + 'px';
    arrow.style.transform = 'rotate(90deg)';
    arrow.classList.add('on-screen');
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
