import { chromium } from "playwright";
import assert from "node:assert/strict";

const modelUrl = "https://raw.githubusercontent.com/s0ck3t/VideoIntoBlenderModel/c1f1fa8f01524d60197c4d65306349e266d339cb/assets/rigs/renderpeople_sophia.fbx";
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
try {
  const page = await browser.newPage();
  page.on("pageerror", error => { globalThis.__pageError = error.message; });
  await page.setContent(`<!doctype html>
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
        const morphNames = [];
        model.traverse(node => {
          if (node.isBone) { bones++; if (/head/i.test(node.name)) hasHead = true; }
          if (node.isMesh && node.morphTargetDictionary) {
            const names = Object.keys(node.morphTargetDictionary);
            if (names.length) { morphMeshes++; morphCount = Math.max(morphCount, names.length); morphNames.push(...names); }
          }
        });
        window.__coraResult = {
          bones, morphCount, morphMeshes, hasHead,
          animationClips: (model.animations || []).map(clip => clip.name),
          height: new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).y
        };
      } catch (error) { window.__coraError = error.stack || error.message; }
    </script>`);
  await page.waitForFunction(() => window.__coraResult || window.__coraError, null, { timeout: 90000 });
  const result = await page.evaluate(() => ({ result: window.__coraResult || null, error: window.__coraError || null }));
  if (result.error) throw new Error(result.error);
  assert.ok(result.result, "FBXLoader returned no result");
  assert.ok(result.result.bones >= 61, `Expected at least 61 bones, got ${result.result.bones}`);
  assert.ok(result.result.morphCount >= 52, `Expected 52 ARKit morphs, got ${result.result.morphCount}`);
  assert.ok(result.result.morphMeshes > 0, "No facial morph mesh was found");
  assert.ok(result.result.hasHead, "No head bone was found");
  assert.ok(result.result.height > 100, `Unexpected source model height: ${result.result.height}`);
  console.log(JSON.stringify(result.result, null, 2));
} finally {
  await browser.close();
}
