import { COLORS, FIRST_ROOM_NAME } from "/shared/config.js";
import { Predictor } from "./predict.js";
import { World } from "./world.js";
import { Input } from "./input.js";
import { Net } from "./net.js";
import { Interpolator } from "./interp.js";
import { HUD } from "./hud.js";
import { Audio } from "./audio.js";
import { Rooms } from "./rooms.js";
import { PublicRooms } from "./public-rooms.js";
import { Closet } from "./closet.js";
import { Wardrobe } from "./wardrobe.js";
import { keepSafe, restore, whenRestored } from "./keep.js";
import { PRIZE } from "/shared/wardrobe.js";
const publicMode = document.documentElement.dataset.mode === "public";
if (publicMode) {
  document.getElementById("name").required = false;
  try { localStorage.getItem("id"); localStorage.setItem("storageCheck", "1"); localStorage.removeItem("storageCheck"); } catch {
    const data = new Map();
    Object.defineProperty(window, "localStorage", { value: { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: k => data.delete(k), key: i => [...data.keys()][i] ?? null, get length() { return data.size; } } });
  }
}
document.getElementById("reload").onclick = () => location.reload();
let early = false; // tapped before the page was ready: remembered until it is
document.getElementById("join").onsubmit = (e) => { e.preventDefault(); early = true; };
const $ = (id) => document.getElementById(id), audio = new Audio();
let color = localStorage.getItem("color"), picked = false;
if (!COLORS.includes(color)) color = COLORS[Math.floor(Math.random() * COLORS.length)];
let world, net, hud, pid, latest, lastFrame = 0, moved = false, frameStarted = false;
let worldBuilt = false, hudBuilt = false;
let currentRoom = null, currentLan = null, attemptedRoom = null, attemptedCode = null, welcomeTimer = null;
const predictor = new Predictor((m) => net.send(m));
const interp = new Interpolator(), canvas = $("world"), input = new Input(canvas, $("stick"), $("knob"));
$("name").value = localStorage.getItem("name") || "";
const colorNames = { caramel: "caramelo", cocoa: "cacau", cream: "creme", rose: "rosa", mint: "menta", sky: "céu" };
const colors = { caramel: "#c98750", cocoa: "#805541", cream: "#ead4a6", rose: "#d89b99", mint: "#9bbba1", sky: "#a8c4cc" };
function drawColors() {
  $("colors").replaceChildren();
  for (const c of COLORS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "color" + (c === color ? " selected" : "");
    b.style.background = colors[c];
    b.setAttribute("aria-label", colorNames[c]);
    b.setAttribute("aria-pressed", c === color);
    b.onclick = () => {
      color = c;
      picked = true;
      drawColors();
    };
    $("colors").append(b);
  }
}
drawColors();
// A storage that was erased is filled again before anybody else reads it.
await restore();
// Who somebody was, unless they have chosen anew since.
function remember() {
  if (!picked && COLORS.includes(localStorage.getItem("color"))) color = localStorage.getItem("color");
  $("name").value ||= localStorage.getItem("name") || "";
  drawColors();
}
remember();
const closet = new Closet(), wardrobe = new Wardrobe(closet);
closet.changed = () => {
  hud?.showShells(closet.shells);
  wardrobe.draw();
  if (!net) return;
  const told = JSON.stringify(net.join.look), look = { ...closet.look };
  net.join.look = look; // also for the next connection
  if (told !== JSON.stringify(look)) net.send({ t: "wear", look });
};
whenRestored(() => { remember(); rooms.restored?.(); closet.load(); closet.changed(); });
// Shells and the prize count as soon as they are heard of, whatever becomes of the picture. The server offers a payment until it hears
// that it arrived; the prize also waits for those who helped and were away at the end.
function receive(S, events = []) {
  const pay = S.players[pid]?.pay, room = currentRoom?.id;
  if (Array.isArray(pay) && pay.length) {
    const amount = closet.collect(pay, room);
    if (amount) hud.paid(amount);
    net.send({ t: "got", n: pay.map((p) => p.n) });
  }
  const ending = events.some((event) => event.e === "done");
  if ((ending || S.done && closet.helped.includes(room)) && closet.give(PRIZE) && !ending) hud.toast("Vocês terminaram! Seu Chapéu de praia está no guarda-roupa");
}
function error(title, text) {
  $("errorTitle").textContent = title;
  $("errorText").textContent = text;
  $("error").hidden = false;
}
function resize() {
  world?.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2));
}
window.addEventListener("resize", resize);
const rooms = new (publicMode ? PublicRooms : Rooms)({ onEnter: ({ id, code, open, unlock }) => startGame({ room: id, code, open, unlock }), playerId, send: (m) => net?.send(m) });
$("join").onsubmit = (e) => {
  e.preventDefault();
  rooms.enterFromForm();
};
function returnToStart(err) {
  clearTimeout(welcomeTimer); welcomeTimer = null;
  net?.stop();
  net = null;
  pid = null;
  latest = null;
  input.enabled = false;
  $("reconnecting").hidden = true;
  wardrobe.close();
  for (const id of ["game", "sheet", "roomSheet", "celebration"]) $(id).hidden = true;
  $("start").hidden = false;
  rooms.showJoinError(err);
  if (!publicMode || err.code === "room" || err.code === "locked") rooms.fetchRooms(publicMode);
}
// Who this phone is for the server: a secret of its own, never shown to anybody.
function playerId() {
  let id = localStorage.getItem("id");
  if (!id) {
    const a = new Uint8Array(16);
    crypto.getRandomValues(a);
    id = Array.from(a, (x) => x.toString(16).padStart(2, "0")).join("");
    localStorage.setItem("id", id);
  }
  return id;
}
function openRoomSheet() {
  if (currentRoom && latest) rooms.openRoomSheet({ room: currentRoom, lan: currentLan, players: Object.values(latest.players || {}), onLeave: () => location.reload() });
}
// open: the key of a room in the list of open ones, instead of its id; unlock: open a new room to everybody as soon as we are in.
function startGame({ room = null, code = null, open = null, unlock = false } = {}) {
  if (net) return; // already on the way in: a double tap opens one connection
  attemptedRoom = room || null;
  attemptedCode = code || null;
  const name = publicMode ? rooms.playerName() : $("name").value.trim().slice(0, 12);
  if (!name) {
    $("name").focus();
    return;
  }
  audio.unlock();
  localStorage.setItem("name", name);
  localStorage.setItem("color", color);
  const id = playerId();
  keepSafe();
  // Built once per page and reused: welcome resets the world, and the HUD
  // appends its buttons and rows only in its constructor.
  if (!worldBuilt) {
    try {
      world = new World(canvas);
      worldBuilt = true;
    } catch {
      error("Não deu para abrir o jogo", "Este aparelho ou navegador não mostra jogos em 3D. Tente em outro.");
      return;
    }
  }
  if (!hudBuilt) {
    hud = new HUD((m) => net?.send(m), audio);
    hudBuilt = true;
    hud.showShells(closet.shells);
    $("room").onclick = openRoomSheet;
  }
  resize();
  $("error").hidden = true;
  $("start").hidden = true;
  $("game").hidden = false;
  input.enabled = true;
  const join = { id, name, color, look: { ...closet.look } };
  if (room) join.room = room;
  if (open) Object.assign(join, { open, known: rooms.read().map((r) => r.id) }); // a room we were invited to is ours in the list too
  if (code) join.code = code;
  net = new Net(join, (m) => {
    if (m.t === "err") {
      clearTimeout(welcomeTimer); welcomeTimer = null; // an answer came: it says what is wrong
      if (m.code === "bad" && publicMode && !pid) returnToStart({ code: "bad", room });
      if (m.code === "crowded") returnToStart({ code: "crowded", room });
      if (m.code === "full") returnToStart({ code: "full", room });
      if (m.code === "room") returnToStart({ code: "room", room });
      if (m.code === "locked") returnToStart({ code: "locked", room });
      if (m.code === "code") returnToStart({ code: "code", room });
      if (m.code === "wait") returnToStart({ code: "wait", seconds: m.seconds, room });
      if (m.code === "version") error("O jogo foi atualizado", "Recarregue para jogar a versão nova.");
      if (m.code === "replaced") error("Você está jogando em outra aba", "Recarregue para jogar aqui.");
      return;
    }
    if (m.t === "welcome") {
      clearTimeout(welcomeTimer); welcomeTimer = null;
      pid = m.you;
      latest = m.S;
      if (m.room) {
        currentRoom = m.room;
        if (publicMode && !m.room.visitor) {
          rooms.remember(m.room);
          net.join.room = m.room.id; // inside by right: also after the room is locked
          delete net.join.open;
          delete net.join.known;
        }
        if (unlock && m.room.owner) net.send({ t: "open", on: true });
        unlock = false;
        currentLan = m.lan ?? null;
        try { localStorage.setItem("room", JSON.stringify({ id: m.room.id, code: m.room.code ?? null })); } catch {}
      } else {
        currentRoom = { id: attemptedRoom || "first", name: attemptedRoom ? "" : FIRST_ROOM_NAME, code: attemptedCode ?? null };
        currentLan = m.lan ?? null;
      }
      interp.reset();
      interp.push(m.S);
      world.setLocal(pid);
      world.reset();
      predictor.place(m.S.players[pid]);
      hud.setRoom(currentRoom.id);
      $("room").classList.toggle("open", !!currentRoom.open);
      if (m.away) hud.toast(`Enquanto você descansava: +${m.away} moedas`);
      receive(m.S);
    }
    if (m.t === "room" && currentRoom) {
      currentRoom = { ...currentRoom, open: m.open === true };
      $("room").classList.toggle("open", currentRoom.open);
      hud.toast(currentRoom.open ? "A sala está aberta para todos" : "A sala está trancada");
      if (!$("roomSheet").hidden) openRoomSheet();
    }
    if (m.t === "snap") {
      latest = m.S;
      receive(m.S, m.ev);
      interp.push(m.S, m.ev);
    }
  }, (status) => $("reconnecting").hidden = !status);
  if (publicMode) welcomeTimer = setTimeout(() => returnToStart({ code: "timeout", room }), 10000);
  if (!frameStarted) {
    frameStarted = true;
    requestAnimationFrame(frame);
  }
}
function frame(now) {
  requestAnimationFrame(frame);
  if (!world || !latest || !pid) return;
  const dt = lastFrame ? Math.min(0.05, (now - lastFrame) / 1e3) : 0;
  lastFrame = now;
  const moving = predictor.update(latest, latest.players[pid], input.get(), dt);
  moved ||= moving;
  const shown = interp.view(now);
  if (!shown) return;
  const { V, events, skipped } = shown;
  if (skipped) world.reset(); // effects from before the page was hidden are over
  // Unseen events get no effects or sound, but their messages still count (an unlock, the celebration).
  hud.events(interp.takeMissed(), pid);
  hud.events(events, pid);
  const me = V.players[pid] || latest.players[pid];
  if (!me) return;
  V.players[pid] = { ...me, x: predictor.pos.x, z: predictor.pos.z, ry: predictor.ry, moving, look: closet.look };
  // In the wardrobe: turned to the camera, hands free, wearing what is tried on.
  const trying = wardrobe.isOpen;
  world.closeUp = trying ? wardrobe.free : null;
  if (trying) Object.assign(V.players[pid], { look: wardrobe.look, carry: [], emote: null, ry: moving ? predictor.ry : Math.sin(now / 1500) * 0.7 });
  // A fault in drawing one frame must not end the game loop's work for the interface.
  try {
    if (events.length) {
      audio.events(events, pid);
      world.events(events, V);
    }
    world.render(V, dt);
  } catch (fault) {
    if (!frame.reported) console.error(fault);
    frame.reported = true;
  }
  hud.update(trying ? { ...V, players: { ...V.players, [pid]: { ...V.players[pid], carry: me.carry } } } : V, pid, world, dt, moved);
}
if (early) rooms.enterFromForm();
