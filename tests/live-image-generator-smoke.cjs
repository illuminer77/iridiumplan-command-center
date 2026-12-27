// Final verification after the current Pages deployment.
const assert = require("node:assert/strict");

const base = "https://illuminer77.github.io/iridiumplan-command-center/";
const deadline = Date.now() + 120000;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let lastError = "GitHub Pages has not served the latest Image Generator build yet.";

(async () => {
  for (let attempt = 1; Date.now() < deadline; attempt++) {
    const cache = "?iridium-smoke=" + Date.now();
    try {
      const [htmlResponse, appResponse, studioResponse] = await Promise.all([
        fetch(base + cache, { cache: "no-store" }),
        fetch(base + "app.js" + cache, { cache: "no-store" }),
        fetch(base + "cora-video-studio.js" + cache, { cache: "no-store" })
      ]);
      assert.equal(htmlResponse.status, 200, "Live index.html must return HTTP 200");
      assert.equal(appResponse.status, 200, "Live app.js must return HTTP 200");
      assert.equal(studioResponse.status, 200, "Live CORA Video Studio must return HTTP 200");
      const [html, app, studio] = await Promise.all([
        htmlResponse.text(), appResponse.text(), studioResponse.text()
      ]);
      assert.ok(html.includes('id="imageGeneratorButton"'), "Live UI must expose Image Generator");
      assert.ok(app.includes("حالت پیش‌فرض فقط یک تولید مستقیم است") && app.includes('value:"0",label:"بدون بازسازی · سریع‌ترین"'), "Live app must expose the fast single-pass default");
      assert.ok(app.includes('activeControlTab = "images"'), "Image Generator button must open its tab");
      assert.ok(app.includes("Pollinations Classic") && app.includes("cora-image-open"), "Live Image Generator must expose the no-key provider");
      assert.ok(app.includes("window.CoraImageEngine") && app.includes("image.pollinations.ai/prompt/"), "Live app must generate directly from the browser using the free no-key image endpoint");
      assert.ok(app.includes("IMAGE_STORAGE_FAILED") && app.includes("/storage/v1/object/cora-generated/"), "Live app must store generated images in the authenticated owner bucket");
      assert.ok(!app.includes("preferHorde") && !app.includes("cora.image.providerPriority"), "Live Image Generator must issue one provider request without stale retries");
      assert.ok(studio.includes('data-act="enhance-image"') && studio.includes("async function enhanceShotImage(index=n)") && studio.includes("upscale_submit") && studio.includes("upscale_status"), "Storyboard must expose AI ×4 enhancement");
      assert.ok(studio.includes("async function generateAllShotImages()") && studio.includes("batchBusy=true"), "Storyboard must support sequential batch generation");
      assert.ok(studio.includes("window.CoraImageEngine.generate"), "Storyboard must use the same direct free browser image engine");
      console.log("LIVE_IMAGE_GENERATOR_OK", JSON.stringify({ attempt, html: htmlResponse.status, app: appResponse.status, studio: studioResponse.status }));
      return;
    } catch (error) {
      lastError = error.message || String(error);
      console.log("Waiting for GitHub Pages update:", lastError);
      await sleep(6000);
    }
  }
  throw new Error("Live Image Generator verification failed after 45 seconds: " + lastError);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
