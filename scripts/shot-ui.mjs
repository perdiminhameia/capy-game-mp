import http from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join } from "node:path";
import { WebSocketServer } from "../vendor/ws/wrapper.mjs";
import { early } from "../tests/fixtures.js";
import { PROTOCOL } from "../shared/config.js";
import { launch, devices } from "./pw.mjs";
const root = process.cwd(), types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png" };
const shotRooms = [
  { id: 'first', name: 'Spring Principal', locked: false, players: 1, places: 4, first: true },
  { id: 'ab12cd34', name: 'Spring do Leo', locked: true, players: 2, places: 4 },
  { id: 'full1', name: 'Spring lotada', locked: false, players: 4, places: 4 },
  { id: 'long1', name: 'Spring de Maria Eduarda', locked: true, players: 1, places: 4 },
  { id: 'empty1', name: 'Spring vazia', locked: false, players: 0, places: 4 },
];
const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(req.url.split("?")[0]);
    if (p === "/api/rooms" && req.method === "GET") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ max: 5, rooms: shotRooms }));
      return;
    }
    if (p === "/api/rooms" && req.method === "POST") {
      res.writeHead(201, { "content-type": "application/json" });
      res.end(JSON.stringify({ id: 'newroom1' }));
      return;
    }
    let file = p === "/" ? "client/index.html" : p.startsWith("/shared/") ? p.slice(1) : "client" + p;
    let data = await readFile(join(root, file));
    res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
const ws = new WebSocketServer({ server, path: "/ws" });
ws.on("connection", (socket) => {
  socket.on("message", (data) => {
    let m = JSON.parse(data);
    if (m.t === "join") {
      let S = early();
      S.players = { [m.id]: { ...S.players.p1, id: m.id, name: m.name, color: m.color, look: m.look, jobs: 2 } };
      socket.send(JSON.stringify({ t: "welcome", v: PROTOCOL, you: m.id, S, away: 0, room: { id: m.room || 'first', name: m.room === 'ab12cd34' ? 'Spring do Leo' : 'Spring Principal', code: m.room === 'ab12cd34' ? '1234' : null }, lan: 'http://192.168.1.20:8377' }));
      socket.tick = setInterval(() => {
        if (socket.readyState === 1) socket.send(JSON.stringify({ t: "snap", S, ev: [] }));
      }, 83);
    }
    if (m.t === "ping") socket.send(JSON.stringify({ t: "pong", n: m.n }));
  });
  socket.on("close", () => clearInterval(socket.tick));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
await mkdir("tests/out", { recursive: true });
let browser;
try {
  browser = await launch("webkit");
  for (const [name, opts] of [["iphone", devices["iPhone 13"]], ["small", { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true }], ["tiny", { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true }], ["landscape", { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true }]]) {
    const ctx = await browser.newContext(opts);
    await ctx.addInitScript(() => localStorage.setItem('closet', JSON.stringify({ shells: 640, owned: ['cap', 'hawaii', 'boots', 'beach'], look: { hat: 'beach', shirt: 'hawaii', shoes: 'boots' } })));
    const page = await ctx.newPage();
    page.on("pageerror", (e) => console.error("PAGE ERROR", e));
    await page.goto(`http://127.0.0.1:${server.address().port}/?room=ab12cd34&code=1234`);
    await page.waitForFunction(() => !document.querySelector('#inviteText').hidden);
    await page.screenshot({ path: `tests/out/${name}-invite.png` });
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.waitForFunction(() => document.querySelectorAll('#roomList .room-row').length >= 4);
    await page.screenshot({ path: `tests/out/${name}-start.png` });
    await page.locator('[aria-label="Apagar Spring vazia"]').click();
    await page.waitForFunction(() => !document.querySelector('#deleteConfirm').hidden);
    await page.screenshot({ path: `tests/out/${name}-delete.png` });
    await page.locator('#deleteCancel').click();
    await page.locator('#newRoom').click();
    await page.locator('#newRoomLocked').click();
    await page.screenshot({ path: `tests/out/${name}-new-room.png` });
    await page.locator('#newRoomCancel').click();
    await page.locator('#name').fill('Ana');
    await page.locator('#roomList .room-row', { hasText: 'Spring do Leo' }).click();
    await page.waitForFunction(() => !document.querySelector('#codePrompt').hidden);
    await page.screenshot({ path: `tests/out/${name}-code.png` });
    await page.locator('#roomCode').fill('1234');
    await page.locator('#codeEnter').click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `tests/out/${name}-game.png` });
    await page.evaluate(() => {
      let c = document.querySelector("#world");
      c.setPointerCapture = () => {
      };
      for (const [type, y] of [["pointerdown", 250], ["pointermove", 200]]) c.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: "touch", bubbles: true, clientX: 180, clientY: y }));
    });
    await page.waitForTimeout(100);
    await page.screenshot({ path: `tests/out/${name}-guide.png` });
    await page.evaluate(() => document.querySelector("#world").dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, pointerType: "touch", bubbles: true })));
    await page.locator("#room").click();
    await page.screenshot({ path: `tests/out/${name}-room-sheet.png` });
    await page.locator("#roomClose").click();
    await page.locator("#upgrades").click();
    await page.screenshot({ path: `tests/out/${name}-upgrades.png` });
    await page.locator("#close").click();
    await page.locator("#closet").click();
    await page.waitForTimeout(900);
    await page.screenshot({ path: `tests/out/${name}-closet.png` });
    for (const [slot, id] of [["hat", "frog"], ["shirt", "float"], ["shoes", "bunny"]]) {
      await page.locator(`[data-slot=${slot}]`).click();
      await page.locator(`[data-id=${id}]`).click();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `tests/out/${name}-closet-${slot}.png` });
    }
    await page.locator("#closetClose").click();
    await page.evaluate(() => document.querySelector("#reconnecting").hidden = false);
    await page.screenshot({ path: `tests/out/${name}-reconnecting.png` });
    await page.evaluate(() => document.querySelector("#celebration").hidden = false);
    await page.screenshot({ path: `tests/out/${name}-celebration.png` });
    await ctx.close();
  }
} finally {
  await browser?.close();
  ws.close();
  server.close();
}
