import { chromium } from "playwright";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { createServer } from "node:http";
import { createReadStream, mkdirSync } from "node:fs";

const modelUrl = "https://raw.githubusercontent.com/s0ck3t/VideoIntoBlenderModel/c1f1fa8f01524d60197c4d65306349e266d339cb/assets/rigs/renderpeople_sophia.fbx";
let server;
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-webgl", "--ignore-gpu-blocklist", "--use-gl=angle", "--use-angle=swiftshader"]
});
try {
  const parsePage = await browser.newPage();
  await parsePage.setContent(`<!doctype html>
    <script type="importmap">
      {"imports":{
        "three":"https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js",
        "three/addons/":"https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/"
      }}
    </script>
    <script type="module">
      import * as THREE from "three";
      import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
      try {
        const model = await new FBXLoader().loadAsync(${JSON.stringify(modelUrl)});
        let bones = 0, morphCount = 0, morphMeshes = 0, hasHead = false;
        model.traverse(node => {
          if (node.isBone) { bones++; if (/head/i.test(node.name)) hasHead = true; }
          if (node.isMesh && node.morphTargetDictionary) {
            const names = Object.keys(node.morphTargetDictionary);
            if (names.length) { morphMeshes++; morphCount = Math.max(morphCount, names.length); }
          }
        });
        window.__coraResult = {
          bones, morphCount, morphMeshes, hasHead,
          animationClips: (model.animations || []).map(clip => clip.name),
          height: new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).y
        };
      } catch (error) { window.__coraError = error.stack || error.message; }
    </script>`);
  await parsePage.waitForFunction(() => window.__coraResult || window.__coraError, null, { timeout: 90000 });
  const parsed = await parsePage.evaluate(() => ({ result: window.__coraResult || null, error: window.__coraError || null }));
  if (parsed.error) throw new Error(parsed.error);
  assert.ok(parsed.result, "FBXLoader returned no result");
  assert.ok(parsed.result.bones >= 61, `Expected at least 61 bones, got ${parsed.result.bones}`);
  assert.ok(parsed.result.morphCount >= 52, `Expected 52 ARKit morphs, got ${parsed.result.morphCount}`);
  assert.ok(parsed.result.morphMeshes > 0, "No facial morph mesh was found");
  assert.ok(parsed.result.hasHead, "No head bone was found");
  assert.ok(parsed.result.height > 100, `Unexpected source model height: ${parsed.result.height}`);

  server = createServer((req, res) => {
    if (req.url === "/assets/cora-renderpeople-sophia.fbx") {
      res.writeHead(200, { "Content-Type": "application/octet-stream", "Access-Control-Allow-Origin": "*" });
      createReadStream(resolve("assets/cora-renderpeople-sophia.fbx")).pipe(res);
    } else { res.writeHead(404); res.end("Not found"); }
  });
  await new Promise(resolveListen => server.listen(0, "127.0.0.1", resolveListen));
  const port = server.address().port;

  const renderPage = await browser.newPage({ viewport: { width: 800, height: 1333 }, deviceScaleFactor: 1 });
  await renderPage.setContent(`<!doctype html><head><base href="http://127.0.0.1:${port}/"></head><style>
    html,body{margin:0;background:#080912}
    .portrait-stage{position:relative;width:600px;height:700px;overflow:hidden}
    .cora-canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
  </style>
  <section class="portrait-stage" id="stage">
    <canvas id="entityCgi" class="cora-canvas"></canvas><span id="coraState"></span>
  </section>
  <script type="importmap">
    {"imports":{
      "three":"https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js",
      "three/addons/":"https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/"
    }}
  </script>`);
  await renderPage.addScriptTag({ path: resolve("cora-face.js") });
  await renderPage.addScriptTag({ path: resolve("cora-avatar-fbx.js") });
  await renderPage.evaluate(() => window.CoraFace.mount(document.getElementById("stage")));
  await renderPage.waitForFunction(() => {
    const c = document.getElementById("entityCgi");
    return c && (c.dataset.renderer === "renderpeople-sophia-photogrammetry" || c.dataset.renderer === "fallback");
  }, null, { timeout: 90000 });
  await renderPage.waitForTimeout(1200);
  mkdirSync("artifacts", { recursive: true });
  await renderPage.screenshot({ path: "artifacts/cora-tablet-viewport.png", fullPage: true });
  for (const direction of ["fullPositiveZ", "fullNegativeZ", "fullPositiveX", "fullNegativeX", "fullPositiveY", "fullNegativeY"]) {
    await renderPage.evaluate(direction => window.CoraFace.debugCamera(direction), direction);
    await renderPage.waitForTimeout(150);
    await renderPage.screenshot({ path: `artifacts/cora-view-${direction}.png`, fullPage: true });
  }
  const rendered = await renderPage.evaluate(() => ({
    debug: window.CoraFace.getDebugInfo(),
    renderer: document.getElementById("entityCgi").dataset.renderer,
    frames: Number(document.getElementById("entityCgi").dataset.frames || 0),
    canvas: { width: document.getElementById("entityCgi").width, height: document.getElementById("entityCgi").height },
    stage: (() => { const r = document.getElementById("stage").getBoundingClientRect(); return { x:r.x, y:r.y, width:r.width, height:r.height }; })()
  }));
  assert.equal(rendered.renderer, "renderpeople-sophia-photogrammetry", `Renderer fell back instead of loading Sophia: ${JSON.stringify(rendered.debug)}`);
  assert.equal(rendered.debug.ready, true, "Cora avatar renderer did not become ready");
  assert.ok(rendered.debug.meshCount > 0, "Cora renderer found no facial morph meshes");
  assert.match(rendered.debug.headBone, /head/i, "Cora renderer did not locate the head bone");
  assert.ok(rendered.frames > 0, "Cora renderer did not draw any frames");

  console.log(JSON.stringify({ asset: parsed.result, renderer: rendered }, null, 2));
} finally {
  if (server) await new Promise(resolveClose => server.close(resolveClose));
  await browser.close();
}
