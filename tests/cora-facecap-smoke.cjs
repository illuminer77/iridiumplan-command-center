const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const vm = require("node:vm");
const { chromium } = require("playwright");

(async () => {
  const root = process.cwd();
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, "http://127.0.0.1").pathname;
    if (pathname === "/tests/cora-facecap-harness.html") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(fs.readFileSync(path.join(root, "tests/cora-facecap-harness.html")));
    } else if (pathname === "/cora-face.js") {
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      res.end(fs.readFileSync(path.join(root, "cora-face.js")));
    } else if (pathname === "/assets/cora-female-face.glb") {
      res.writeHead(200, { "content-type": "model/gltf-binary", "cache-control": "no-store" });
      fs.createReadStream(path.join(root, "assets/cora-female-face.glb")).pipe(res);
    } else if (pathname === "/assets/iridium-avatar.jpg") {
      res.writeHead(200, { "content-type": "image/jpeg", "cache-control": "no-store" });
      fs.createReadStream(path.join(root, "assets/iridium-avatar.jpg")).pipe(res);
    } else { res.writeHead(404); res.end("not found"); }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch({
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"]
  });
  try {
    const appHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
    const appJs = fs.readFileSync(path.join(root, "app.js"), "utf8");
    new vm.Script(appJs, { filename: "app.js" });
    assert.match(appHtml, /id="coraListenButton"/, "The portrait must expose a direct talk/listen control.");
    assert.match(appHtml, /id="coraAudioButton"/, "The portrait must expose an audio toggle.");
    assert.match(appJs, /function playNativeSpeech\(/, "Device speech fallback must exist if cloud TTS fails.");
    const faceJs = fs.readFileSync(path.join(root, "cora-face.js"), "utf8");
    assert.match(faceJs, /host\.removeEventListener\("pointerdown", pointerDown\)/, "Remount must remove the old pointerdown handler before attaching it again.");
    assert.match(faceJs, /https:\/\/esm\.sh\/three@/, "A second CDN must be available when the primary Three.js CDN fails.");
     assert.match(faceJs, /cora-female-face\.glb\?v=20261228-facecap-rig-v1/, "The generated face-cap GLB must be the active reference model.");
    assert.match(faceJs, /runtimePromise = null;/, "A failed runtime import must not poison all future initialization attempts.");
    assert.match(faceJs, /destroy\(\);\s*errorText = message;/, "A failed face load must release partial WebGL resources so the next mount can retry.");
    assert.match(faceJs, /else if \(!initialized\) initialize\(\)/, "A remount after a failed load must retry initialization.");
    assert.match(appJs, /speechSynthesis\.speak\(utterance\)/, "Device speech fallback must actually play audio.");
    assert.match(appJs, /SpeechRecognition \|\| window\.webkitSpeechRecognition/, "Speech input must use the browser recognition API.");
    const page = await browser.newPage({ viewport: { width: 620, height: 620 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    // Force the fallback CDN so this test proves recovery when jsDelivr is unreachable.
    await page.route("https://cdn.jsdelivr.net/npm/three@0.180.0/**", route => route.abort("failed"));
    page.on("console", message => {
      // The blocked jsDelivr requests are deliberate; the esm.sh fallback must take over.
      if (message.type() === "error" && message.text() !== "Failed to load resource: net::ERR_FAILED") errors.push(message.text());
    });
    await page.goto("http://127.0.0.1:" + server.address().port + "/tests/cora-facecap-harness.html");
    await page.evaluate(() => window.CoraFace.mount(document.querySelector(".portrait-stage")));
    await page.waitForFunction(() => {
      const info = window.CoraFace && window.CoraFace.getDebugInfo();
      return info && (info.ready || info.error);
    }, null, { timeout: 45000 });
    const initial = await page.evaluate(() => window.CoraFace.getDebugInfo());
    console.log("INITIAL_DIAGNOSTIC: " + JSON.stringify(initial));
    if (!initial.ready) {
      await page.screenshot({ path: path.join(root, "cora-facecap-preview.png") });
      throw new Error("Cora reference face failed to load: " + (initial.error || "unknown load error"));
    }
    await page.waitForFunction(() => window.CoraFace.getDebugInfo().frames > 2, null, { timeout: 20000 });
    await page.screenshot({ path: path.join(root, "cora-facecap-preview.png") });
    console.log("DIAGNOSTIC: particleCount=" + initial.particleCount + ", meshes=" + initial.meshes.length + ", hairMeshes=" + initial.hairMeshes.length + ", meshInfo=" + JSON.stringify(initial.meshes));
    assert.equal(initial.ready, true, "The reference-derived female 3D head must load.");
    assert.equal(initial.renderer, "threejs-reference-female-particles");
    assert.ok(initial.particleCount >= 4000, "The mobile-sized face must retain a dense 3D surface particle cloud.");
    assert.ok(initial.particleCount <= 6500, "The mobile-sized face must stay within its GPU particle budget.");
    assert.ok(initial.hairMeshes.includes("cora-hair-shell"), "The reference-textured curved 3D hair shell must be present.");
    assert.ok(initial.hairMotionEnabled === true, "The hairstyle must have a live idle motion driver.");
    assert.match(fs.readFileSync(path.join(root, "cora-face.js"), "utf8"), /hairGroup\.rotation\.z\s*=\s*Math\.sin/, "Hair motion must be driven by a time-based sway.");
    assert.equal(initial.hairTextureMapped, true, "The hairstyle must use the actual reference portrait texture.");
assert.equal(initial.faceMeshName, "cora-face-surface");
    assert.equal(initial.textureMapped, true, "The reference portrait texture must be mapped onto the 3D face.");
    assert.ok(initial.headShellVertices >= 30000, "The full high-resolution head shell must be present.");
    assert.equal(initial.eyeCenters.length, 2, "Both 3D eyes must be present.");
    assert.ok(Math.abs(initial.jawOpenInfluence) < 0.05, "The neutral jaw must be held closed.");
    assert.ok(initial.mouthSealVisible === true, "The closed-mouth seal must cover the mouth opening at rest.");
    assert.equal(initial.mouthSealVisible, true, "A closed mouth seal must cover the base model mouth at rest.");
    assert.equal(initial.mouthLineVisible, true, "The neutral lip line must be visible.");
    assert.equal(initial.teethVisible, false, "Teeth must not show when Cora is resting.");
    assert.ok(initial.morphNames.length >= 20, "The reference face must expose its facial morph rig.");
    assert.ok(initial.morphNames.some(n => n.toLowerCase().includes("jawopen")), "Jaw morph target is required.");
    assert.ok(initial.morphNames.includes("eyeBlinkLeft"), "Left blink morph target is required.");
    assert.ok(initial.morphNames.includes("eyeBlinkRight"), "Right blink morph target is required.");
    await page.evaluate(() => {
      window.CoraFace.setSpeechText("سلام، من کورا هستم");
      window.CoraFace.setSpeechProgress(0.4);
      window.CoraFace.setVoiceLevel(0.8);
      window.CoraFace.setState("speaking");
    });
    await page.waitForTimeout(320);
    const speaking = await page.evaluate(() => window.CoraFace.getDebugInfo());
    assert.equal(speaking.state, "speaking");
    assert.ok(speaking.frames > initial.frames, "The 3D head must keep rendering while speaking.");
    assert.ok(speaking.jawOpen > 0.02, "Audio and viseme controls must open the actual jaw morph.");
    assert.equal(speaking.mouthSealVisible, false, "The mouth seal must retract during speech.");
    assert.equal(speaking.teethVisible, true, "Teeth must appear when Cora speaks.");
    assert.equal(speaking.mouthCavityVisible, true, "The mouth cavity must open during speech.");
    await page.screenshot({ path: path.join(root, "cora-facecap-speaking.png") });
    assert.deepEqual(errors, [], "The model and Three.js runtime must load without browser errors.");
    console.log("PASS: Reference-derived female 3D head rendered within the optimized mobile budget at " + initial.particleCount + " live surface particles; " + initial.morphNames.length + " morph targets; jaw/blink and speech controls verified.");
    console.log("MORPHS: " + initial.morphNames.join(", "));
    console.log("NODES: " + JSON.stringify(initial.nodes));
    console.log("MOUTH_GEOMETRY: " + JSON.stringify({ seal: initial.mouthSealWorld, teeth: initial.teethBounds, head: initial.headBounds, eyes: initial.eyeCenters }));
    console.log("MESHES: " + JSON.stringify(initial.meshes));
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
