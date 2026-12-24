const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

(async () => {
  const root = process.cwd();
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, "http://127.0.0.1").pathname;
    if (pathname === "/tests/cora-facecap-harness.html") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(fs.readFileSync(path.join(root, "tests/cora-facecap-harness.html")));
      return;
    }
    if (pathname === "/assets/facecap.glb") {
      res.writeHead(200, { "content-type": "model/gltf-binary", "cache-control": "no-store" });
      fs.createReadStream(path.join(root, "assets/facecap.glb")).pipe(res);
      return;
    }
    res.writeHead(404); res.end("not found");
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const browser = await chromium.launch({
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"]
  });
  try {
    const page = await browser.newPage({ viewport: { width: 620, height: 620 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
    await page.goto("http://127.0.0.1:" + port + "/tests/cora-facecap-harness.html");
    await page.waitForFunction(() => window.__modelLoaded || window.__modelError, null, { timeout: 45000 });
    const info = await page.evaluate(() => window.__modelInfo || { error: window.__modelError });
    assert.ok(info.morphNames && info.morphNames.length >= 20, "FaceCap model must expose facial morph targets.");
    assert.ok(info.morphNames.some(n => n.toLowerCase().includes("jawopen")), "Model must include jawOpen for lip sync.");
    assert.ok(info.morphNames.some(n => n.toLowerCase().includes("eyeblinkleft")), "Model must include eye blink morph targets.");
    assert.ok(info.morphNames.some(n => n.toLowerCase().includes("eyeblinkright")), "Model must include both eye blink morph targets.");
    await page.screenshot({ path: "cora-facecap-preview.png" });
    const moved = await page.evaluate(() => window.__applyMorph("jawOpen", 0.72));
    assert.equal(moved, true, "Jaw morph target must be controllable.");
    await page.waitForTimeout(120);
    assert.deepEqual(errors, [], "FaceCap model must load without browser runtime errors.");
    console.log("PASS: FaceCap GLB loaded with " + info.morphNames.length + " facial morphs; jaw and blink targets are available.");
    console.log("MORPHS: " + info.morphNames.join(", "));
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
