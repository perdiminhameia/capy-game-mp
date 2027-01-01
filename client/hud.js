import { PLACES, TRIP_SECONDS, isOpen, handsStuck, padLimit, padVisible, playerCapacity, placeOf } from '/shared/config.js';
import { distanceTo } from '/shared/move.js';
import { CLOTHES, JOBS } from '/shared/wardrobe.js';
import { icon } from './icons.js';
import { canTravel, finishedIn, placeId, placeWithArticle } from './rooms.js';
const $ = id => document.getElementById(id);
const STUCK_AFTER = 5;      // seconds without a taker for full hands before the guide points at the compost basket
const NOTE_TIME = 5000, NOTE_GAP = 1500;   // ms a hint about something new stays, and at least until the next one
const TOAST_TIME = 3500, TOAST_MIN = 2000, TOAST_WAITING = 4;
const SHEETS = ['sheet', 'roomSheet', 'closetSheet'];
const CART_HALF = 32;   // the pizza and its arrow, also when the arrow is diagonal
const NAME_MAX = 152;   // the player's tag (its CSS max-width) before the next measurement
const overCart = (b, x, y) => x + CART_HALF > b.left && x - CART_HALF < b.right && y + CART_HALF > b.top && y - CART_HALF < b.bottom;
const sheetOpen = () => SHEETS.some(id => !$(id).hidden);
const text = (id, value) => { if ($(id).textContent !== value) $(id).textContent = value; };
const guides = {
  spring: ['Arraste o dedo para andar', 'Pare na árvore para pegar laranjas', 'Leve laranjas a um cliente', 'Pegue as moedas', 'Pare no quadrado para comprar'],
  autumn: ['Arraste o dedo para andar', 'Pare na parreira para colher uvas', 'Pare na prensa e espere o suco!', 'Leve o suco a quem está na tina', 'Pegue as moedas', 'Pare no quadrado para comprar'],
  summer: ['Arraste o dedo para andar', 'Pare no coqueiro para pegar cocos', 'Pare no balcão e espere a água de coco!', 'Leve a água de coco a quem está na água', 'Pegue as moedas', 'Pare no quadrado para comprar'],
};
// Said once per phone when the thing is there, by what it looks like: a station's model, the animal that helps, or the savings box.
const notes = {
  cart: 'Andem ao lado do carrinho!',
  pot: 'Leve pinhão à panela e sirva quentinho!',
  bench: 'Traga o que falta para montar a pizza',
  oven: 'Leve a pizza ao forno. Ela nunca queima!',
  table: 'A mesa toda divide uma pizza',
  bed: 'Com tomate sai pizza marguerita!',
  longTable: 'Quando o sino tocar, levem os ingredientes ao carrinho!',
  bananaTree: 'Banana com canela! Pegue as bananas no pé',
  smokehouse: 'Calabresa e cebola fazem uma pizza caprichada',
  burrinho: 'O burrinho chegou! Ele ajuda a levar o carrinho',
  vendor: 'Pare ao lado do vendedor para pegar biscoitos!',
  freezer: 'Leve cocos à máquina para fazer picolés!',
  acaiBar: 'Açaí! Pegue a tigela e leve às frutas!',
  chairs: 'Fique parado na marca da areia para trazer o guarda-sol',
  truck: 'O caminhão espera até o último queijo. Espete, asse e sirva!',
  net: 'Pare no fim do píer: a rede de camarão enche mais rápido',
  jaguar: 'A onça chegou! Ela ajuda a empurrar o guarda-sol',
  savings: 'Sobraram moedas? Guarde no castelo de areia, ou deixe para o fim',
};
const pieceText = { spring: 'O castelo ganhou mais um pedaço!', summer: 'O castelo ganhou mais um pedaço!', autumn: 'O forno-capivara ganhou mais um pedaço!' };
const endings = {
  spring: { title: 'Que lugar maravilhoso!', text: 'Vocês criaram algo muito especial.' },
  autumn: { title: 'Que fazenda aconchegante!', text: 'O forno-capivara está aceso. Pizza para todos!' },
  summer: { title: 'Que praia linda!', text: 'O castelo de areia ficou pronto. Olhem os fogos!' },
};

export class HUD {
  constructor(send, audio) {
    this.send = send;
    this.audio = audio;
    this.amount = 0;
    this.guideProgress = new Map();
    this.beachSeen = localStorage.getItem('beachSeen') === '1';
    this.farmSeen = localStorage.getItem('farmSeen') === '1';
    this.visitedSummer = localStorage.getItem('visitedSummer') === '1';
    this.names = new Map();
    this.nameSizes = new WeakMap();
    this.tossBox = {};
    this.cartMarker = document.createElement('div');
    this.cartMarker.className = 'cart-marker';
    this.cartMarker.setAttribute('aria-hidden', 'true');
    this.cartMarker.hidden = true;
    this.cartMarker.innerHTML = `<span class="cart-direction"></span>${icon('pizza')}`;
    $('names').append(this.cartMarker);
    this.upgradeRows = new Map();
    this.roomId = 'first';
    this.notes = [];
    this.note = null;         // the hint on screen now
    this.noteAfter = 0;
    this.toastQueue = [];
    this.news = null;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.note) { this.note = null; this.showToast(''); }
      this.updateToasts();
    });
    this.onParty = () => {};  // the beach's ending wants the sky free
    $('room').innerHTML = icon('room');
    const setMute = () => {
      $('mute').innerHTML = icon(audio.muted ? 'mute' : 'sound');
      $('mute').setAttribute('aria-pressed', audio.muted);
      $('mute').setAttribute('aria-label', 'Sem som');
    };
    setMute();
    $('mute').onclick = () => { audio.toggle(); setMute(); };
    $('tripIcon').innerHTML = icon('trip');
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
    $('toss').onclick = () => send({ t: 'drop', in: this.place });
    $('keep').onclick = () => { $('celebration').hidden = true; };
  }
  setPlace(S, roomId) {
    const id = placeId(S);
    this.toast('');
    if (this.roomId === roomId && this.config === placeOf(S)) return;
    this.cancelCelebration();
    this.roomId = roomId;
    this.place = id;
    const { stations, unlocks, upgrades, first } = this.config = placeOf(S);
    const starter = Object.values(stations).find(s => s.type === 'machine' && s.to === first && !s.unlock);
    const raw = Object.values(stations).find(s => s.type === 'source' && s.item === (starter?.from || first) && !s.unlock);
    const pool = Object.values(stations).find(s => s.type === 'pool' && !s.unlock);
    const pad = Object.keys(unlocks).find(id => unlocks[id].after.length === 0);
    this.targets = starter ? [null, raw, starter, pool, pool?.pile, unlocks[pad]?.pad] : [null, raw, pool, pool?.pile, unlocks[pad]?.pad];
    this.sourceItems = new Set(Object.values(stations).filter(s => s.type === 'source').map(s => s.item));
    this.starter = starter;
    this.firstPad = pad;
    // A truck that is still on its way is not there yet.
    const things = [
      ...(id === 'autumn' ? [['cart', S => ['toOven', 'toTable'].includes(S.feasts?.festa?.st)]] : []),
      ...Object.entries(stations).map(([stationId, s]) => [s.model, S => isOpen(S, stationId) && S.movers?.[stationId]?.here !== false]),
      ...Object.entries(unlocks).filter(([, u]) => u.helper).map(([unlockId, u]) => [this.config.helpers[u.helper], S => !!S.unlocked[unlockId]]),
      // not before people know what coins are for
      ...Object.entries(unlocks).filter(([, u]) => u.fills).map(([id]) => ['savings', S => Object.keys(S.unlocked).length > 3 && padVisible(S, id) && padLimit(S, id) > (S.pads[id] || 0)]),
    ];
    this.note = null;
    this.noteAfter = 0;
    this.notes = Object.entries(notes).flatMap(([look, message]) => {
      const there = things.filter(([thing]) => thing === look).map(([, check]) => check), key = `guideNote:${id}:${look}`;
      return there.length && localStorage.getItem(key) !== '1' ? [{ key, message: look === 'savings' && id === 'autumn' ? 'Sobraram moedas? Guarde no forno-capivara, ou deixe para o fim' : message, ready: S => there.some(check => check(S)) }] : [];
    });
    this.guideKey = id === 'spring' ? 'guideDone' : `guideDone:${id}`;
    this.guideDone = !guides[id] || localStorage.getItem(this.guideKey) === '1';
    this.guideInitialized = false;
    const guideId = JSON.stringify([roomId, id]);
    if (!this.guideProgress.has(guideId)) this.guideProgress.set(guideId, { step: 0, served: false, collected: false });
    this.progress = this.guideProgress.get(guideId);
    this.guideStarted = performance.now();
    this.stuckFor = 0;
    this.stuck = false;
    this.amount = S.wallet;
    text('wallet', S.wallet.toLocaleString('pt-BR'));
    text('upgradePlace', this.config.name);
    this.cartMarker.hidden = true;
    this.cartLayout = null;
    for (const node of this.names.values()) node.remove();
    this.names.clear();
    for (const id of ['guide', 'guideArrow', 'toss', 'carry', 'shellsPop', 'emotes', 'celebration']) $(id).hidden = true;
    $('closet').classList.remove('news');
    if (id === 'autumn') this.sawFarm();
    if (id === 'summer') {
      this.sawBeach();
      if (!this.visitedSummer) localStorage.setItem('visitedSummer', '1');
      this.visitedSummer = true;
    }
    this.createUpgradeRows(upgrades);
  }
  sawFarm() { this.farmSeen = true; localStorage.setItem('farmSeen', '1'); }
  sawBeach() {
    if (this.beachSeen) return;
    this.beachSeen = true;
    localStorage.setItem('beachSeen', '1');
  }
  createUpgradeRows(upgrades) {
    $('upgradeList').replaceChildren();
    this.upgradeRows.clear();
    const from = this.place;
    for (const [id, upgrade] of Object.entries(upgrades)) {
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
      button.onclick = () => this.send({ t: 'buy', id, in: from });
      row.append(symbol, info, button);
      $('upgradeList').append(row);
      this.upgradeRows.set(id, { button, dots, level: -1 });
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
  showToast(message, travel = false) {
    clearTimeout(this.toastTimer);
    this.toastTimer = null;
    $('toast').classList.toggle('travel-message', travel);
    text('toast', message);
  }
  toast(message, travel = false) {
    if (message && !travel) { this.queueToast(message); return; }
    this.toastQueue.length = 0;
    this.news = this.note = null; // a hint that was cut short comes again
    this.showToast(message, travel);
    if (travel) this.toastTimer = setTimeout(() => this.showToast(''), TOAST_TIME);
  }
  queueToast(message, kind) {
    if ($('toast').classList.contains('travel-message') || this.news?.message === message || this.toastQueue.some(item => item.message === message)) return;
    const current = this.news;
    this.toastQueue.push({ message, kind });
    this.updateToasts();
    if (this.toastQueue.length > TOAST_WAITING) {
      const light = this.toastQueue.findIndex(item => ['piece', 'join', 'leave'].includes(item.kind));
      const optional = light >= 0 ? light : this.toastQueue.findIndex(item => !['unlock', 'bell'].includes(item.kind));
      // In an all-unlock burst, keep the announcements rather than throw away an unlock.
      if (optional >= 0) this.toastQueue.splice(optional, 1);
    }
    if (this.news === current) this.scheduleToast();
  }
  updateToasts() {
    if (!this.news && !this.toastQueue.length) return;
    if (document.hidden || !$('arrival').hidden || sheetOpen() || !$('celebration').hidden) {
      if (this.news?.since !== undefined) { this.news.since = undefined; this.showToast(''); }
      return;
    }
    this.news ||= this.toastQueue.shift();
    if (this.news.since !== undefined) return;
    this.note = null;
    this.showToast(this.news.message);
    this.news.since = performance.now();
    this.scheduleToast();
  }
  scheduleToast() {
    if (this.news?.since === undefined) return;
    clearTimeout(this.toastTimer);
    const time = this.toastQueue.length ? TOAST_MIN : TOAST_TIME;
    this.toastTimer = setTimeout(() => {
      this.updateToasts();
      if (this.news.since === undefined) return;
      this.news = null;
      this.showToast('');
      this.updateToasts();
    }, Math.max(0, time - (performance.now() - this.news.since)));
  }
  showTrip(S, asker, waiting) {
    const trip = S?.trip, place = trip && Object.hasOwn(PLACES, trip.to) ? trip.to : null;
    $('trip').hidden = !place;
    $('stay').disabled = !!waiting;
    if (!place) { this.announcedTrip = null; text('tripStatus', ''); return; }
    this.cancelCelebration();
    const request = `${asker || 'Uma capivara'} quer ir para ${placeWithArticle(place)}!`;
    const seconds = Math.max(1, Math.min(TRIP_SECONDS, Math.ceil(trip.left) || TRIP_SECONDS));
    if (request !== this.announcedTrip) text('tripStatus', `${request} Partindo em ${seconds} ${seconds === 1 ? 'segundo' : 'segundos'}.`);
    this.announcedTrip = request;
    text('tripRequest', request);
    text('tripCountdown', `Partindo em ${seconds}…`);
  }
  events(events, S, pid) {
    const { ending, unlocks, upgrades } = this.config;
    for (const event of events) {
      if (!event.hid && (!event.pid || event.pid === pid)) {
        if (event.e === 'serve') this.progress.served = true;
        if (event.e === 'collect') this.progress.collected = true;
        if (this.place === 'autumn') {
          const station = this.config.stations[event.src || event.to];
          const learned = this.progress.learned ||= {};
          if (event.e === 'pick' && station?.type === 'source') learned.pick = true;
          if (event.e === 'put' && (station?.type === 'machine' || station?.type === 'bench')) learned.put = true;
          if (event.e === 'serve') learned.serve = true;
          if (event.e === 'collect') learned.collect = true;
          if (event.e === 'pour') learned.buy = true;
        }
      }
      if (event.e === 'done' && unlocks[ending]) this.celebrate(S);
      const message = {
        unlock: unlocks[event.id] && `Novidade: ${unlocks[event.id].name}`,
        upgrade: upgrades[event.id] && `Melhorou: ${upgrades[event.id].name}`,
        piece: pieceText[this.place],
        bell: this.place === 'autumn' && 'O sino tocou: pizza gigante!',
        feast: this.place === 'autumn' && 'Pizza gigante! Todos felizes!',
        join: `${event.name} chegou`,
        leave: `${event.name} saiu`,
      }[event.e];
      if (message) this.queueToast(message, event.e);
    }
  }
  cancelCelebration() {
    clearTimeout(this.celebrationTimer);
    this.celebrationTimer = null;
    if (this.celebrationTap) document.removeEventListener('pointerdown', this.celebrationTap, true);
    this.celebrationTap = null;
    this.celebrationObserver?.disconnect();
    this.celebrationObserver = null;
  }
  // Once per phone for each room and place.
  celebrate(S) {
    const key = this.place !== 'spring' ? `celebratedPlace:${this.place}:${this.roomId}` : this.roomId !== 'first' ? `celebrated:${this.roomId}` : 'celebrated';
    if (localStorage.getItem(key) === '1') return;
    localStorage.setItem(key, '1');
    const { prize } = this.config, party = this.place !== 'spring';
    text('celebrationTitle', endings[this.place].title);
    text('celebrationText', endings[this.place].text);
    $('celebrationPrize').hidden = !prize;
    if (prize) {
      $('celebrationHat').src = `/art/clothes/${prize}.png`;
      text('celebrationPrizeText', `Vocês ganharam o ${CLOTHES[prize].name}! Está no guarda-roupa.`);
    }
    const next = { spring: 'summer', summer: 'autumn' }[this.place];
    $('goBeach').hidden = !next || !canTravel(S, next);
    text('goBeach', next === 'autumn' ? 'Ir para a fazenda' : 'Ir para a praia');
    $('goBeach').dataset.to = next || '';
    $('goSpring').hidden = this.place !== 'summer';
    // At the beach the sunset and the fireworks are the party: a small card below them, and nothing else in the way.
    $('celebration').classList.toggle('party', party);
    if (this.place === 'summer') {
      for (const id of ['sheet', 'roomSheet', 'emotes']) $(id).hidden = true;
      this.onParty();
    }
    const show = () => {
      this.cancelCelebration();
      $('celebration').hidden = false;
      $('keep').focus({ preventScroll: true });
    };
    if (this.place === 'autumn') {
      const from = performance.now() + 4000;   // whoever walks on meanwhile still sees the show
      // A tap in the garden can skip ahead, but a tap opening or using a sheet cannot.
      this.celebrationTap = e => {
        if (e.target === $('world') && !sheetOpen() && performance.now() >= from) show();
      };
      document.addEventListener('pointerdown', this.celebrationTap, true);
      this.celebrationTimer = setTimeout(() => {
        this.celebrationTimer = null;
        if (!sheetOpen()) { show(); return; }
        this.celebrationObserver = new MutationObserver(() => { if (!sheetOpen()) show(); });
        for (const id of SHEETS) this.celebrationObserver.observe($(id), { attributeFilter: ['hidden'] });
      }, 8000);
    } else show();
  }
  update(S, pid, world, dt, moved) {
    if (S.trip && (this.celebrationTimer || this.celebrationObserver)) this.cancelCelebration();
    this.updateToasts();
    const player = S.players[pid];
    if (!player) return;
    this.amount += (S.wallet - this.amount) * Math.min(1, dt * 6);
    text('wallet', Math.round(this.amount).toLocaleString('pt-BR'));
    $('carry').hidden = !player.carry.length;
    text('carryText', `${player.carry.length}/${playerCapacity(S)}`);
    const jobs = Math.min(JOBS, player.jobs || 0);
    if (jobs !== this.jobs) {
      this.jobs = jobs;
      [...$('paws').children].forEach((paw, i) => paw.classList.toggle('on', i < jobs));
      $('closet').classList.toggle('ready', jobs === JOBS);
      $('closet').setAttribute('aria-label', `Guarda-roupa. ${jobs === JOBS ? 'Pronto para receber conchinhas' : `${jobs} de ${JOBS} tarefas`}`);
    }
    let affordable = false;
    for (const [id, upgrade] of Object.entries(this.config.upgrades)) {
      const level = Math.min(upgrade.costs.length, Math.max(0, S.upgrades[id] || 0));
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
          coin.setAttribute('aria-hidden', 'true');
          coin.innerHTML = icon('coin');
          row.button.append(coin, document.createTextNode(String(price)));
        }
        row.button.setAttribute('aria-label', price === undefined ? `${upgrade.name}: nível máximo` : `${upgrade.name}: ${price} moedas`);
      }
      row.button.disabled = price === undefined || price > S.wallet;
    }
    $('upgrades').classList.toggle('ready', affordable);
    this.affordable = affordable;
    this.updateCompost(S, player, world, dt);
    this.updateNotes(S);
    this.updateGuide(S, player, world, moved);
    this.updateNames(S, pid, world);
    this.updateCartMarker(S, world);
  }
  // Next to the compost basket: a button that hides neither the basket nor anybody beside it: in front of them, or on a
  // sideways phone, where that space is missing, in the free part of the bottom row. Only the tap throws things away.
  updateCompost(S, player, world, dt) {
    const { stations } = this.config, compost = stations.compost;
    if (!compost || !isOpen(S, 'compost')) return;
    const { x, z, reach } = compost, n = player.carry.length;
    const there = n > 0 && distanceTo('compost', player.x, player.z, stations) <= reach;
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
    const xAt = sideways ? free : Math.max(half, Math.min(innerWidth - half, at.x));
    const underMessages = $('toast').textContent ? Math.max(195, innerHeight / 4 + 60) : 130;
    const yAt = sideways ? innerHeight - 68 : Math.min(innerHeight - 135, Math.max(underMessages, at.y));
    button.style.left = xAt + 'px';
    button.style.top = yAt + 'px';
    this.tossBox.left = xAt - half;
    this.tossBox.right = xAt + half;
    this.tossBox.top = yAt;
    this.tossBox.bottom = yAt + 52;
  }
  updateGuide(S, player, world, moved) {
    const progress = this.progress, serveAt = this.starter ? 3 : 2;
    if (!this.guideInitialized) {
      this.guideInitialized = true;
      // Keep the old rule for returning garden phones, not for people who learned to play at the beach.
      if (this.place === 'spring' && !this.visitedSummer && Object.values(S.unlocked).some(Boolean)) this.finishGuide();
    }
    if (!this.guideDone && this.place === 'autumn') {
      const learned = progress.learned ||= {};
      if (moved) learned.move = true;
      if (player.carry.some(item => this.sourceItems.has(item))) learned.pick = true;
      if (player.carry.includes(this.starter?.to)) learned.put = true;
      if (learned.pick && learned.put && learned.serve && learned.collect) this.finishGuide();
      else progress.step = !learned.move && !learned.pick && !learned.put && !learned.serve && !learned.collect ? 0 : !learned.pick ? 1 : !learned.put ? 2 : !learned.serve ? 3 : 4;
    } else if (!this.guideDone) {
      if (progress.step === 0 && moved) progress.step = 1;
      if (progress.step === 1 && (this.starter ? player.carry.some(item => item === this.starter.from || item === this.starter.to) : player.carry.length)) progress.step = 2;
      if (this.starter && progress.step === 2 && (player.carry.includes(this.starter.to) || progress.served)) progress.step = serveAt;
      if (progress.step === serveAt && progress.served) progress.step++;
      if (progress.step === serveAt + 1 && progress.collected) progress.step++;
      if (progress.step === serveAt + 2) {
        const pad = this.config.unlocks[this.firstPad]?.pad;
        const near = pad && Math.hypot(player.x - pad.x, player.z - pad.z) < 2;
        // Bought already, perhaps by the others long ago: there is no square left to point at.
        if (S.unlocked[this.firstPad] || (this.starter && S.pads[this.firstPad] > 0 && near)) this.finishGuide();
      }
    }
    // Also in a room that began at the beach: the news is for who finished spring.
    const beach = this.place === 'spring' && !this.beachSeen && finishedIn(S, 'spring') && $('celebration').hidden;
    const farm = this.place === 'summer' && !this.farmSeen && this.guideDone && !this.note && !this.notes.some(note => note.ready(S)) && finishedIn(S, 'summer') && $('celebration').hidden;
    const news = beach || farm;
    const shop = this.guideDone && this.affordable && !this.upgradesSeen && !this.note;   // one hint at a time
    const message = this.note && !this.stuck ? '' : this.stuck ? 'Ninguém quer isso? Jogue fora na composteira' : news ? (farm ? 'A fazenda abriu!' : 'A praia abriu!') :
      !this.guideDone ? guides[this.place][progress.step] : shop ? 'Você já pode comprar uma melhoria!' : '';
    $('guide').hidden = !message;
    $('guide').classList.toggle('beach-guide', news && !this.stuck);
    text('guideText', message);
    let target = this.stuck ? this.config.stations.compost : !this.note && !news && !this.guideDone ? this.targets[progress.step] : null;
    if (target && !this.stuck && !news && !this.guideDone && progress.step === serveAt + 1) {
      let best = Infinity; target = null;
      for (const id in S.piles) {
        const amount = S.piles[id], pile = this.config.stations[id]?.pile;
        if (!pile || amount <= 0) continue;
        const d = (pile.x - player.x) ** 2 + (pile.z - player.z) ** 2;
        if (d < best) { best = d; target = pile; }
      }
    }
    if (target && !this.stuck && this.place === 'autumn' && progress.step === serveAt) {
      target = S.guests.find(g => g.st === 'wait' && g.want?.item === this.starter?.to) || target;
    }
    const button = this.stuck ? null : news ? $('room') : this.guideDone && shop ? $('upgrades') : null;
    const arrow = $('guideArrow');
    arrow.hidden = !target && !button;
    if (button) this.pointAtButton(arrow, button);
    if (target) this.positionArrow(arrow, world.screenOf(target.x, 0, target.z), true);
  }
  finishGuide() {
    this.guideDone = true;
    localStorage.setItem(this.guideKey, '1');
  }
  // The hints about new things wait for the first steps, the way to the compost basket and whatever covers the game.
  updateNotes(S) {
    const learned = this.progress.learned || {};
    const allowEarly = this.place === 'autumn' && (performance.now() - this.guideStarted >= 40000 || (!!learned.move + !!learned.pick + !!learned.put + !!learned.serve + !!learned.collect + !!learned.buy) >= 2);
    const busy = (!this.guideDone && !allowEarly) || this.stuck || S.trip || !$('arrival').hidden || sheetOpen() || !$('celebration').hidden || document.hidden;
    if (this.note && busy) { this.note = null; this.showToast(''); }
    if (busy) return;
    for (const note of this.notes) if (!note.due && note.ready(S)) note.due = true;
    if (this.news || this.toastQueue.length || $('toast').textContent || performance.now() < this.noteAfter) return;
    // A cart that has arrived meanwhile needs nobody beside it: that hint waits for the next trip.
    const note = this.notes.find(note => note.due && (!note.key.endsWith(':cart') || note.ready(S)));
    if (!note) return;
    this.note = note;
    this.showToast(note.message);
    this.toastTimer = setTimeout(() => {
      // Only a hint that was there to read counts as told.
      if (!document.hidden && !sheetOpen()) {
        localStorage.setItem(note.key, '1');
        this.notes = this.notes.filter(other => other !== note);
        this.noteAfter = performance.now() + NOTE_GAP;
      }
      this.note = null;
      this.showToast('');
    }, NOTE_TIME);
  }
  pointAtButton(arrow, button) {
    const box = button.getBoundingClientRect(), below = box.top < innerHeight / 2;
    arrow.style.left = box.left + box.width / 2 - arrow.offsetWidth / 2 + 'px';
    arrow.style.top = (below ? box.bottom + 3 : box.top - 46) + 'px';
    arrow.style.transform = below ? 'rotate(-90deg)' : 'rotate(90deg)';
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
  measureCartLayout(now, w, h) {
    const last = this.cartLayout;
    if (last && w === last.w && h === last.h && now - last.at < 250) return last;
    const hud = [...document.querySelectorAll('#game .top, #game .bottom, #game .messages, #trip')]
      .map(node => node.getBoundingClientRect()).filter(box => box.width && box.height);
    // Only the tags' sizes are cached. Their screen positions can change every frame.
    for (const name of this.names.values()) this.nameSizes.set(name, { text: name.lastElementChild.textContent, w: name.offsetWidth, h: name.offsetHeight });
    return this.cartLayout = { at: now, w, h, hud };
  }
  cartFits(x, y, boxes) {
    for (const box of boxes) if (overCart(box, x, y)) return false;
    if (!$('toss').hidden && overCart(this.tossBox, x, y)) return false;
    // The emote buttons may have just opened, before any measurements: reserve their whole corner.
    if (!$('emotes').hidden && x + CART_HALF > innerWidth - 185 && y + CART_HALF > innerHeight - 140 && y - CART_HALF < innerHeight - 80) return false;
    for (const tag of this.names.values()) {
      const size = this.nameSizes.get(tag), measured = size?.text === tag.lastElementChild.textContent;
      if (Math.abs(x - parseFloat(tag.style.left)) < CART_HALF + (measured ? size.w : NAME_MAX) / 2 &&
          Math.abs(y - parseFloat(tag.style.top)) < CART_HALF + (measured ? size.h : 28) / 2) return false;
    }
    return true;
  }
  updateCartMarker(S, world) {
    const cart = S.feasts?.festa, marker = this.cartMarker, w = innerWidth, h = innerHeight;
    if (this.place !== 'autumn' || !cart || !['order', 'toOven', 'toTable'].includes(cart.st) || sheetOpen()) { marker.hidden = true; return; }
    const point = world.screenOf(cart.x, 0, 0);
    if (point.visible && point.x >= 0 && point.x <= w && point.y >= 0 && point.y <= h) { marker.hidden = true; return; }
    const { hud } = this.measureCartLayout(performance.now(), w, h);
    const x = Math.max(CART_HALF, Math.min(w - CART_HALF, point.x));
    const preferred = Math.max(88, Math.min(h - 88, point.y));
    // Try the closest free spot on this edge before looking further in. If the screen is
    // full, don't paint over a name or cover a button just to show the marker.
    for (let lane = 0; lane < 3; lane++) {
      const left = x + (w / 2 - x) * lane / 2;
      for (let step = 0; step <= 2 * Math.ceil(h / 24); step++) {
        const y = preferred + (step % 2 ? 1 : -1) * Math.ceil(step / 2) * 24;
        if (y < CART_HALF || y > h - CART_HALF || !this.cartFits(left, y, hud)) continue;
        marker.style.left = left + 'px';
        marker.style.top = y + 'px';
        marker.firstElementChild.style.transform = `rotate(${Math.atan2(point.y - h / 2, point.x - w / 2) * 180 / Math.PI}deg)`;
        marker.hidden = false;
        return;
      }
    }
    marker.hidden = true;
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
