import { COLORS, playerSpeed } from "/shared/config.js";
import { walk, resolve } from "/shared/move.js";
import { World } from "./world.js";
import { Input } from "./input.js";
import { Net } from "./net.js";
import { Interpolator } from "./interp.js";
import { HUD } from "./hud.js";
import { Audio } from "./audio.js";
const $ = (id) => document.getElementById(id), audio = new Audio();
let color = localStorage.getItem("color") || COLORS[0], world, net, hud, pid, latest, pos, ry = 0, moving = false, lastSend = 0, lastFrame = 0, diverged = 0, moved = false;
const interp = new Interpolator(), canvas = $("world"), input = new Input(canvas, $("stick"), $("knob"));
$("name").value = localStorage.getItem("name") || "";
const colors = { caramel: "#c98750", cocoa: "#805541", cream: "#ead4a6", rose: "#d89b99", mint: "#9bbba1", sky: "#a8c4cc" };
function drawColors() {
  $("colors").replaceChildren();
  for (const c of COLORS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "color" + (c === color ? " selected" : "");
    b.style.background = colors[c];
    b.setAttribute("aria-label", c);
    b.setAttribute("aria-pressed", c === color);
    b.onclick = () => {
      color = c;
      drawColors();
    };
    $("colors").append(b);
  }
}
drawColors();
function error(title, text) {
  $("errorTitle").textContent = title;
  $("errorText").textContent = text;
  $("error").hidden = false;
}
function resize() {
  world?.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2));
}
window.addEventListener("resize", resize);
$("join").onsubmit = (e) => {
  e.preventDefault();
  const name = $("name").value.trim().slice(0, 12);
  if (!name) return;
  audio.unlock();
  localStorage.setItem("name", name);
  localStorage.setItem("color", color);
  let id = localStorage.getItem("id");
  if (!id) {
    const a = new Uint8Array(16);
    crypto.getRandomValues(a);
    id = Array.from(a, (x) => x.toString(16).padStart(2, "0")).join("");
    localStorage.setItem("id", id);
  }
  try {
    world = new World(canvas);
  } catch {
    error("WebGL2 unavailable", "This device or browser cannot open the 3D springs.");
    return;
  }
  resize();
  $("start").hidden = true;
  $("game").hidden = false;
  input.enabled = true;
  hud = new HUD((m) => net?.send(m), audio);
  net = new Net({ id, name, color }, (m) => {
    if (m.t === "err") {
      if (m.code === "full") error("Springs are full", "Please try again when a spot opens.");
      if (m.code === "version") error("Update available", "Reload to get the latest version.");
      return;
    }
    if (m.t === "welcome") {
      pid = m.you;
      world.setLocal(pid);
      latest = m.S;
      pos = { ...latest.players[pid] };
      ry = pos.ry;
      diverged = 0;
      interp.frames = [];
      interp.push(m.S);
      if (m.away) hud.toast(`While you were away: +${m.away}`);
    }
    if (m.t === "snap") {
      latest = m.S;
      interp.push(m.S);
      let ev = m.ev || [];
      world.events(ev, m.S);
      audio.events(ev, pid);
      hud.events(ev, pid);
    }
  }, (status) => $("reconnecting").hidden = !status);
  requestAnimationFrame(frame);
};
function frame(now) {
  requestAnimationFrame(frame);
  if (!world || !latest || !pos || !pid) return;
  let dt = lastFrame ? Math.min(0.05, (now - lastFrame) / 1e3) : 0;
  lastFrame = now;
  let dir = input.get(), was = moving;
  moving = Math.hypot(dir.x, dir.z) > 0.01;
  if (moving) {
    moved = true;
    pos = { ...pos, ...walk(latest, pos, dir, playerSpeed(latest), dt) };
    ry = Math.atan2(dir.x, dir.z);
  }
  let resolved = resolve(latest, pos.x, pos.z);
  let pushed = Math.hypot(resolved.x - pos.x, resolved.z - pos.z) > 1e-5;
  pos = { ...pos, ...resolved };
  let server = latest.players[pid];
  if (server) {
    if (Math.hypot(pos.x - server.x, pos.z - server.z) > 1.5) diverged += dt;
    else diverged = 0;
    if (diverged > 0.5) {
      pos = { ...pos, x: server.x, z: server.z };
      diverged = 0;
    }
  }
  if (moving && now - lastSend >= 1e3 / 15 || !moving && was || pushed) {
    net.send({ t: "move", x: pos.x, z: pos.z, ry, moving });
    lastSend = now;
  }
  const V = interp.view(now);
  if (!V) return;
  V.players = { ...V.players, [pid]: { ...latest.players[pid] || pos, x: pos.x, z: pos.z, ry, moving } };
  world.render(V, dt);
  hud.update(V, pid, world, dt, moved);
}
