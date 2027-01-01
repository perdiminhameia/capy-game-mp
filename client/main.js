import { COLORS, FIRST_ROOM_NAME, PLACES } from "/shared/config.js";
import { Predictor } from "./predict.js";
import { World } from "./world.js";
import { Input } from "./input.js";
import { Net } from "./net.js";
import { Interpolator } from "./interp.js";
import { LEVELS, Quality } from "./quality.js";
import { HUD } from "./hud.js";
import { Audio } from "./audio.js";
import { Rooms, canTravel, closeRoomSheet, finishedIn, placeId, placeTitle, showPlaces } from "./rooms.js";
import { icon } from "./icons.js";
import { PublicRooms } from "./public-rooms.js";
import { Closet } from "./closet.js";
import { Wardrobe } from "./wardrobe.js";
import { keepSafe, restore, whenRestored } from "./keep.js";
import { CLOTHES } from "/shared/wardrobe.js";
const publicMode = document.documentElement.dataset.mode === "public";
if (publicMode) document.getElementById("name").required = false;
try { localStorage.getItem("id"); localStorage.setItem("storageCheck", "1"); localStorage.removeItem("storageCheck"); } catch {
  const data = new Map();
  // Some browsers can still read a full or read-only store. Keep it for this visit.
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k !== null) data.set(k, localStorage.getItem(k));
    }
  } catch {}
  Object.defineProperty(window, "localStorage", { value: { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: k => data.delete(k), key: i => [...data.keys()][i] ?? null, get length() { return data.size; } } });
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
let connected = false, worldPlace = "spring", worldLayout, arrivalPending = false, arrivalTimer, returnFocus;
let travelWait = 0, stayWait = 0, travelTimer, tripAsker;
const send = (m) => { if (connected) net?.send(m); };
const predictor = new Predictor(send);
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
// Shells and the prizes count as soon as they are heard of, whatever becomes of the picture. The server offers a payment until it hears
// that it arrived; a place's prize also waits for those who helped there and were away at the end.
function receive(S, events = [], endedBefore = null) {
  const pay = S.players[pid]?.pay, room = currentRoom?.id, place = placeId(S);
  if (Array.isArray(pay) && pay.length) {
    const amount = closet.collect(pay, room, place);
    if (amount) hud.paid(amount);
    net.send({ t: "got", n: pay.map((p) => p.n) });
  }
  const ended = events.some((event) => event.e === "done") ? place : null, late = [];
  for (const [id, { prize }] of Object.entries(PLACES)) {
    const now = id === ended || id === endedBefore;
    const helped = id === "spring" ? closet.helped.includes(room) : closet.helpedIn.includes(`${id}:${room}`);
    if ((now || helped && finishedIn(S, id)) && closet.give(prize) && !now) late.push(CLOTHES[prize].name);
  }
  if (late.length) hud.toast(late.length > 1 ? "Vocês terminaram! Os chapéus novos estão no guarda-roupa" : `Vocês terminaram! Seu ${late[0]} está no guarda-roupa`);
}
function nameOf(id, before = latest) {
  return latest?.players[id]?.name || before?.players[id]?.name;
}
function showTravel() {
  if (!hud) return;
  const now = performance.now();
  hud.showTrip(latest, nameOf(latest?.trip?.by) || tripAsker, !connected || now < stayWait);
  if (!latest) return;
  const waiting = !connected || now < travelWait;
  showPlaces(latest, askToTravel, waiting);
  $("goBeach").disabled = $("goSpring").disabled = waiting || !!latest.trip;
}
function waitToTravel(ms, stay = false) {
  clearTimeout(travelTimer);
  if (stay) stayWait = performance.now() + ms;
  else travelWait = performance.now() + ms;
  travelTimer = setTimeout(showTravel, ms + 20);
  showTravel();
}
function askToTravel(to) {
  if (!connected || !latest || latest.trip || performance.now() < travelWait || !canTravel(latest, to)) return;
  net.send({ t: "travel", to });
  if (to === "summer") hud.sawBeach();
  if (to === "autumn") hud.sawFarm();
  $("celebration").hidden = true;
  closeRoomSheet();
  waitToTravel(1800); // suppress a double tap, but let people try again if the request was refused
}
$("goBeach").onclick = () => askToTravel($("goBeach").dataset.to || "summer");
$("goSpring").onclick = () => askToTravel("spring");
$("stay").onclick = () => {
  if (!connected || !latest?.trip || performance.now() < stayWait) return;
  net.send({ t: "stay" });
  waitToTravel(1800, true);
};
function finishArrival() {
  clearTimeout(arrivalTimer);
  arrivalPending = false;
  $("arrival").hidden = true;
  $("arrival").classList.remove("leaving");
  $("game").inert = false;
  input.enabled = !!latest;
  if (returnFocus) $(returnFocus).focus({ preventScroll: true });
  returnFocus = null;
}
$("arrival").addEventListener("animationend", finishArrival);
function resetScene(S, ev = []) {
  const place = placeId(S);
  if (place !== worldPlace) {
    clearTimeout(arrivalTimer);
    const active = document.activeElement;
    if (wardrobe.isOpen) returnFocus = "closet";
    else if (!$("sheet").hidden) returnFocus = "upgrades";
    else if (!$("roomSheet").hidden || active && active !== document.body) returnFocus = "room";
    $("arrivalTitle").textContent = placeTitle(place);
    $("arrivalStatus").textContent = `Chegamos! ${placeTitle(place)}`;
    $("arrivalIcon").innerHTML = icon(place);
    $("arrival").classList.remove("leaving");
    $("arrival").hidden = false;
    $("game").inert = true;
    arrivalPending = true;
    input.enabled = false;
    wardrobe.close();
    for (const id of ["roomSheet", "sheet", "celebration"]) $(id).hidden = true;
    world.setPlace?.(place, S.layouts);
    worldPlace = place;
    tripAsker = null;
    travelWait = stayWait = 0;
    clearTimeout(travelTimer);
  } else if (S.layouts?.[place] !== worldLayout) world.setPlace?.(place, S.layouts); // another room of the same season
  worldLayout = S.layouts?.[place];
  input.reset();
  moved = false;
  lastFrame = 0;
  interp.reset();
  interp.push(S, ev);
  world.setLocal(pid);
  world.closeUp = null;
  world.reset();
  predictor.place(S.players[pid]);
  hud.setPlace(S, currentRoom.id);
  audio.setPlace(place);
  rooms.moved?.(currentRoom.id, place);
}
function error(title, text) {
  $("errorTitle").textContent = title;
  $("errorText").textContent = text;
  $("error").hidden = false;
}
const quality = new Quality(resize);
function resize() {
  if (!world) return;
  const { dpr, shadows } = LEVELS[quality.level];
  world.shadowEvery = shadows;
  world.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, dpr));
  quality.redraw();
}
window.addEventListener("resize", resize);
let resumeAtLatest = false;
document.addEventListener("visibilitychange", () => { if (!document.hidden) resumeAtLatest = true; });
const rooms = new (publicMode ? PublicRooms : Rooms)({ onEnter: ({ id, code, open, unlock }) => startGame({ room: id, code, open, unlock }), playerId, send: (m) => net?.send(m) });
$("join").onsubmit = (e) => {
  e.preventDefault();
  rooms.enterFromForm();
};
function returnToStart(err) {
  hud?.cancelCelebration();
  audio.stopParty();
  clearTimeout(welcomeTimer); welcomeTimer = null;
  net?.stop();
  net = null;
  pid = null;
  latest = null;
  currentRoom = null;
  connected = false;
  clearTimeout(travelTimer);
  travelWait = stayWait = 0;
  tripAsker = null;
  returnFocus = null;
  finishArrival();
  hud?.toast("");
  showTravel();
  input.reset();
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
  if (!currentRoom || !latest) return;
  if (finishedIn(latest, "spring")) hud.sawBeach();
  if (finishedIn(latest, "summer")) hud.sawFarm();
  rooms.openRoomSheet({ room: currentRoom, lan: currentLan, players: Object.values(latest.players), onLeave: () => location.reload() });
  showTravel();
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
  // Keep the renderer when changing rooms or places.
  if (!worldBuilt) {
    try {
      world = new World(canvas, worldPlace);
      worldBuilt = true;
    } catch {
      error("Não deu para abrir o jogo", "Este aparelho ou navegador não mostra jogos em 3D. Tente em outro.");
      return;
    }
  }
  if (!hudBuilt) {
    hud = new HUD(send, audio);
    hudBuilt = true;
    hud.showShells(closet.shells);
    hud.onParty = () => wardrobe.close();
    $("room").onclick = openRoomSheet;
  }
  resize();
  $("error").hidden = true;
  $("start").hidden = true;
  $("game").hidden = false;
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
      connected = true;
      travelWait = stayWait = 0;
      tripAsker = null;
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
      } else if (!currentRoom) {
        currentRoom = { id: attemptedRoom || "first", name: attemptedRoom ? "" : FIRST_ROOM_NAME, code: attemptedCode ?? null };
        currentLan = m.lan ?? null;
      }
      const place = placeId(m.S), arrived = place !== worldPlace;
      resetScene(m.S, arrived ? [{ e: "arrive", place }] : []);
      input.enabled = $("arrival").hidden;
      $("room").classList.toggle("open", !!currentRoom.open);
      if (m.away) hud.toast(`Enquanto você descansava: +${m.away} moedas`);
      receive(m.S);
      showTravel();
    }
    if (m.t === "room" && currentRoom) {
      currentRoom = { ...currentRoom, open: m.open === true };
      $("room").classList.toggle("open", currentRoom.open);
      hud.toast(currentRoom.open ? "A sala está aberta para todos" : "A sala está trancada");
      if (!$("roomSheet").hidden) openRoomSheet();
    }
    if (m.t === "snap" && pid && connected) {
      const before = latest, place = placeId(m.S), events = m.ev || [];
      latest = m.S;
      if (place !== worldPlace) {
        const at = events.findIndex((e) => e.e === "arrive" && e.place === place);
        // One server batch can straddle the crossing; only its destination's events follow the reset.
        const arrival = at < 0 ? [{ e: "arrive", place }] : events.slice(at);
        const endedBefore = at > 0 && events.slice(0, at).some((e) => e.e === "done") ? placeId(before) : null;
        resetScene(m.S, arrival);
        receive(m.S, arrival, endedBefore);
      } else {
        receive(m.S, events);
        interp.push(m.S, events);
        if (m.S.trip) {
          tripAsker = nameOf(m.S.trip.by, before) || tripAsker;
          travelWait = 0;
        } else {
          tripAsker = null;
          stayWait = 0;
        }
        const stayed = events.findLast((e) => e.e === "stay");
        if (stayed) {
          const who = nameOf(stayed.pid, before) || "Uma capivara";
          if (document.activeElement === $("stay")) $("room").focus({ preventScroll: true });
          hud.toast(`${who} preferiu ficar aqui.`, true);
          waitToTravel(5000);
        }
      }
      showTravel();
    }
  }, (status) => {
    $("reconnecting").hidden = !status;
    if (status) { connected = false; input.reset(); showTravel(); }
  });
  if (publicMode) welcomeTimer = setTimeout(() => returnToStart({ code: "timeout", room }), 10000);
  if (!frameStarted) {
    frameStarted = true;
    requestAnimationFrame(frame);
  }
}
function frame(now) {
  requestAnimationFrame(frame);
  if (!world || !latest?.players[pid] || document.hidden || !quality.frame(now)) return;
  const dt = lastFrame ? Math.min(0.05, (now - lastFrame) / 1e3) : 0;
  lastFrame = now;
  const moving = predictor.update(latest, latest.players[pid], input.get(), dt);
  moved ||= moving;
  const resumed = resumeAtLatest;
  if (resumed) { interp.skipToLatest(); resumeAtLatest = false; }
  const shown = interp.view(now);
  if (!shown) return;
  const { V, events, skipped } = shown;
  if (resumed || skipped) world.reset(); // effects from before the page was hidden are over
  // Unseen events get no effects or sound, but their messages still count (an unlock, the celebration).
  hud.events(interp.takeMissed(), V, pid);
  hud.events(events, V, pid);
  const me = V.players[pid] || latest.players[pid];
  if (!me) return;
  V.players[pid] = { ...me, x: predictor.pos.x, z: predictor.pos.z, ry: predictor.ry, moving, look: closet.look };
  // In the wardrobe: turned to the camera, hands free, wearing what is tried on.
  const trying = wardrobe.isOpen;
  world.closeUp = trying ? wardrobe.free : null;
  if (trying) Object.assign(V.players[pid], { look: wardrobe.look, carry: [], emote: null, ry: moving ? predictor.ry : Math.sin(now / 1500) * 0.7 });
  // A countdown can also arrive in a snapshot after its event was missed.
  audio.syncTrip(V);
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
  audio.nearVendor(V, V.players[pid], now);
  audio.nearCart(V, V.players[pid], now);
  if (arrivalPending) {
    arrivalPending = false;
    $("arrival").classList.add("leaving");
    arrivalTimer = setTimeout(finishArrival, 1100); // also when animations are disabled
  }
}
if (early) rooms.enterFromForm();
