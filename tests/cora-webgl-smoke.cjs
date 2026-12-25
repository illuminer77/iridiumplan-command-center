const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({
    headless: true,
    args: [
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-webgl",
      "--ignore-gpu-blocklist",
      "--enable-unsafe-swiftshader"
    ]
  });
  try {
    const page = await browser.newPage({ viewport: { width: 620, height: 620 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    await page.goto(pathToFileURL(path.resolve("tests/cora-webgl-harness.html")).href);
    const mounted = await page.evaluate(() => window.CoraFace.mount(document.querySelector(".portrait-stage")));
    assert.equal(mounted, true, "Cora WebGL2 renderer must mount.");
    await page.waitForFunction(() => {
      const canvas = document.getElementById("entityCgi");
      return canvas && canvas.dataset.ready === "1" && canvas.dataset.renderer === "webgl2-volumetric-face";
    }, null, { timeout: 15000 });
    const before = await page.evaluate(() => {
      const canvas = document.getElementById("entityCgi");
      return {
        width: canvas.width,
        height: canvas.height,
        frames: Number(canvas.dataset.frames || 0),
        renderer: canvas.dataset.renderer
      };
    });
    assert.ok(before.width > 100 && before.height > 100, "WebGL render target must have a useful resolution.");
    assert.equal(before.renderer, "webgl2-volumetric-face");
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
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
