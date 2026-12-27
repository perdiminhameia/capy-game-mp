import http from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join } from "node:path";
import { WebSocketServer } from "../vendor/ws/wrapper.mjs";
import { early } from "../tests/fixtures.js";
import { PROTOCOL } from "../shared/config.js";
import { launch, devices } from "./pw.mjs";
const root = process.cwd(), types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png" };
const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(req.url.split("?")[0]);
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
      S.players = { [m.id]: { ...S.players.p1, id: m.id, name: m.name, color: m.color } };
      socket.send(JSON.stringify({ t: "welcome", v: PROTOCOL, you: m.id, S, away: 0 }));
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
  for (const [name, opts] of [["iphone", devices["iPhone 13"]], ["small", { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true }], ["landscape", { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true }]]) {
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    page.on("pageerror", (e) => console.error("PAGE ERROR", e));
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.screenshot({ path: `tests/out/${name}-start.png` });
    await page.locator("#name").fill("Ana");
    await page.locator(".primary").first().click();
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
    await page.locator("#upgrades").click();
    await page.screenshot({ path: `tests/out/${name}-upgrades.png` });
    await page.locator("#close").click();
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
