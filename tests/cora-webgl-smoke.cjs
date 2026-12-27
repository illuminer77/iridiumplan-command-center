const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.resolve(".");
const mime = { ".html":"text/html; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".css":"text/css; charset=utf-8", ".glb":"model/gltf-binary", ".jpg":"image/jpeg", ".png":"image/png" };

(async () => {
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
    const file = path.resolve(root, "." + pathname);
    if (!file.startsWith(root + path.sep) && file !== root) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (error, body) => {
      if (error) { res.writeHead(404); return res.end("Not found"); }
      res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream", "Access-Control-Allow-Origin": "*" });
      res.end(body);
    });
  });
  await new Promise(resolve => server.listen(4173, "127.0.0.1", resolve));
  const browser = await chromium.launch({
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"]
  });
  try {
    const page = await browser.newPage({ viewport: { width: 620, height: 620 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("requestfailed", request => errors.push("REQUEST_FAILED " + request.url() + " " + (request.failure()?.errorText || "")));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    await page.goto("http://127.0.0.1:4173/tests/cora-webgl-harness.html");
    const mounted = await page.evaluate(() => window.CoraFace.mount(document.querySelector(".portrait-stage")));
    assert.equal(mounted, true, "Cora WebGL2 renderer must mount.");
    await page.waitForFunction(() => {
      const canvas = document.getElementById("entityCgi");
      return canvas && canvas.dataset.ready === "1" && canvas.dataset.renderer === "threejs-reference-female-particles";
    }, null, { timeout: 60000 }).catch(async error => { const debug = await page.evaluate(() => ({ debug: window.CoraFace?.getDebugInfo?.(), canvas: { ready: document.getElementById("entityCgi")?.dataset.ready, renderer: document.getElementById("entityCgi")?.dataset.renderer }, body: document.body.innerText.slice(0, 500) })); throw new Error(error.message + " | DEBUG " + JSON.stringify(debug) + " | ERRORS " + JSON.stringify(errors)); });
    const before = await page.evaluate(() => {
      const canvas = document.getElementById("entityCgi");
      return { width: canvas.width, height: canvas.height, frames: Number(canvas.dataset.frames || 0), renderer: canvas.dataset.renderer };
    });
    assert.ok(before.width > 100 && before.height > 100, "WebGL render target must have a useful resolution.");
    assert.equal(before.renderer, "threejs-reference-female-particles");
    assert.ok(before.frames > 0, "The WebGL renderer must complete an actual draw call.");
    await page.screenshot({ path: "cora-webgl-preview.png" });
    await page.evaluate(() => {
      window.CoraFace.setSpeechText("سلام، من کورا هستم");
      window.CoraFace.setSpeechProgress(0.35);
      window.CoraFace.setVoiceLevel(0.8);
      window.CoraFace.setState("speaking");
    });
    await page.waitForTimeout(250);
    const speaking = await page.evaluate(() => {
      const canvas = document.getElementById("entityCgi");
      return { state: canvas.dataset.state, frames: Number(canvas.dataset.frames || 0) };
    });
    assert.equal(speaking.state, "speaking", "Live speech controls must reach the renderer.");
    assert.ok(speaking.frames > before.frames, "The face must continue rendering while speaking.");
    assert.deepEqual(errors, [], "Browser console must stay free of runtime errors.");
    console.log("PASS: WebGL2 shader compiled, linked and rendered; speech controls reached the face.");
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
