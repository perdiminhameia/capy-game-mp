// The wardrobe sheet: trying on, buying and wearing. While it is open the camera comes close (World.closeUp) and the local player shows
// `look`: what is worn, or what is being tried on, which only this phone sees.
import { PLACES } from '/shared/config.js';
import { CLOTHES, DREAM, SLOTS } from '/shared/wardrobe.js';
import { icon } from './icons.js';
import { placeWithArticle } from './rooms.js';

const $ = (id) => document.getElementById(id);
const TABS = { hat: 'Chapéus', shirt: 'Roupas', shoes: 'Calçados' };
const amount = (n) => n.toLocaleString('pt-BR');
const picture = (id) => `/art/clothes/${id}.png`;
// How a prize is won: by finishing the place that gives it.
const howToWin = (id) => `Terminem ${placeWithArticle(Object.keys(PLACES).find((place) => PLACES[place].prize === id))} para ganhar`;

export class Wardrobe {
  constructor(closet) {
    this.closet = closet;
    this.slot = 'hat';
    this.trying = null;
    this.built = false;
    $('closet').onclick = () => this.open();
    $('closetClose').onclick = () => this.close();
    $('closetSheet').onclick = (e) => { if (e.target === $('closetSheet')) this.close(); };
    $('closetAction').onclick = () => this.act();
    $('dream').onclick = () => { this.slot = CLOTHES[DREAM].slot; this.tap(DREAM); };
  }
  get isOpen() { return !$('closetSheet').hidden; }
  get look() { return this.trying ? { ...this.closet.look, [CLOTHES[this.trying].slot]: this.trying } : this.closet.look; }
  // The part of the screen the sheet leaves free, in CSS pixels.
  get free() {
    const box = $('closetSheet').querySelector('.sheet').getBoundingClientRect();
    return box.left > 60 && box.right > innerWidth - 2 ? { x: box.left / 2, y: innerHeight / 2, w: box.left, h: innerHeight } : { x: innerWidth / 2, y: (box.top + 60) / 2, w: innerWidth, h: box.top - 60 };
  }
  open() {
    if (!this.built) this.build();
    $('closetSheet').hidden = false;
    document.body.classList.add('trying');
    localStorage.setItem('closetSeen', '1');
    this.closet.load();
    this.draw();
  }
  close() {
    $('closetSheet').hidden = true;
    document.body.classList.remove('trying');
    this.trying = null;
  }
  build() {
    this.built = true;
    for (const slot of SLOTS) {
      const tab = document.createElement('button');
      tab.type = 'button'; tab.className = 'closet-tab'; tab.dataset.slot = slot; tab.textContent = TABS[slot];
      tab.onclick = () => { this.slot = slot; this.trying = null; this.draw(); };
      $('closetTabs').append(tab);
    }
    $('dreamPicture').src = picture(DREAM);
    $('dreamName').textContent = CLOTHES[DREAM].name;
    this.cards = new Map();
    for (const [id, item] of Object.entries(CLOTHES)) {
      const card = document.createElement('button'), image = document.createElement('img'), label = document.createElement('span');
      card.type = 'button'; card.className = 'cloth'; card.dataset.id = id;
      image.src = picture(id); image.alt = ''; image.width = image.height = 64;
      label.className = 'cloth-label';
      card.append(image, label);
      card.onclick = () => this.tap(id);
      $('closetGrid').append(card);
      this.cards.set(id, { card, label, item });
    }
  }
  tap(id) {
    if (this.closet.owns(id)) { this.trying = null; this.closet.toggle(id); } else this.trying = this.trying === id ? null : id;
    this.draw();
  }
  act() {
    const id = this.trying;
    if (id && this.closet.buy(id)) { this.trying = null; this.bought = id; }
    this.draw();
  }
  draw() {
    if (!this.built || !this.isOpen) return;
    const { closet, trying } = this;
    $('closetShells').textContent = amount(closet.shells);
    for (const tab of $('closetTabs').children) { const on = tab.dataset.slot === this.slot; tab.classList.toggle('selected', on); tab.setAttribute('aria-pressed', on); }
    const price = CLOTHES[DREAM].price, have = Math.min(price, closet.shells);
    $('dream').hidden = closet.owns(DREAM);
    $('dreamBar').style.width = `${(have / price) * 100}%`;
    $('dreamCount').textContent = `${amount(have)} / ${amount(price)}`;
    for (const [id, { card, label, item }] of this.cards) {
      const owned = closet.owns(id), worn = closet.look[item.slot] === id;
      card.hidden = item.slot !== this.slot;
      card.classList.toggle('worn', worn && !(trying && CLOTHES[trying].slot === item.slot));
      card.classList.toggle('trying', trying === id);
      card.classList.toggle('locked', !owned);
      const state = worn ? 'Usando' : owned ? 'É seu' : item.prize ? 'Prêmio' : amount(item.price);
      label.innerHTML = owned || item.prize ? '' : icon('shell');
      label.append(state);
      card.setAttribute('aria-label', `${item.name}: ${owned ? state : item.prize ? `${state}. ${howToWin(id)}` : `${state} conchinhas`}`);
      card.setAttribute('aria-pressed', worn);
    }
    const item = trying && CLOTHES[trying], button = $('closetAction'), missing = item && !item.prize ? item.price - closet.shells : 0;
    $('closetHint').textContent = item ? item.name : this.bought ? `${CLOTHES[this.bought].name}: agora é seu!` : 'Faça 3 tarefas e ganhe conchinhas quando algo novo abrir. No fim, clientes felizes também dão.';
    $('closetHint').classList.toggle('name', !!(item || this.bought));
    this.bought = null;
    button.hidden = !item;
    if (!item) return;
    button.disabled = !!item.prize || missing > 0;
    button.innerHTML = item.prize || missing > 0 ? '' : icon('shell');
    button.append(item.prize ? howToWin(trying) : missing > 0 ? `Faltam ${amount(missing)} conchinhas` : `Comprar por ${amount(item.price)}`);
  }
}
