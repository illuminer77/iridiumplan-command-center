// Verify the deployed CORA image pipeline and its no-key free fallback.
const assert = require("node:assert/strict");

const base = "https://illuminer77.github.io/iridiumplan-command-center/";
const deadline = Date.now() + 120000;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));



(async () => {
  let lastError = "GitHub Pages has not served the latest CORA Image Generator build yet.";
  for (let attempt = 1; Date.now() < deadline; attempt++) {
    const cache = "?cora-live-smoke=" + Date.now();
    try {
      const [htmlResponse, appResponse, studioResponse] = await Promise.all([
        fetch(base + cache, { cache: "no-store" }),
        fetch(base + "app.js" + cache, { cache: "no-store" }),
        fetch(base + "cora-video-studio.js" + cache, { cache: "no-store" })
      ]);
      assert.equal(htmlResponse.status, 200, "Live index.html must return HTTP 200");
      assert.equal(appResponse.status, 200, "Live app.js must return HTTP 200");
      assert.equal(studioResponse.status, 200, "Live CORA Video Studio must return HTTP 200");
      const [html, app, studio] = await Promise.all([htmlResponse.text(), appResponse.text(), studioResponse.text()]);
      const imageBuild = Number((html.match(/app\.js\?v=202612\d+-cora-(?:image-pool|cloudflare-flux)-v(\d+)/) || [])[1] || 0);
      assert.ok(imageBuild >= 55, "Pages must publish CORA image engine build v55 or newer");
      assert.ok(html.includes("cora-video-studio.js?v=20261229-storage-rest-v7"), "Pages must reference the current storyboard build");
      assert.ok(html.includes("cora-face.js?v=20261228-facecap-rig-v3"), "Pages must load the current 3D particle-face rig");
      assert.ok(html.includes('id="imageGeneratorButton"'), "Live UI must expose Image Generator");
      assert.ok(app.includes("async function prepareImagePlan") && app.includes("async function generatePanelComposite") && app.includes("composePanelBlobs"), "Live app must validate and compose exact-count independent stages");
      assert.ok(app.includes("async function generateCloudflareImage") && app.includes("async function generateFreeImage") && app.includes("for (const candidate of candidates)") && !app.includes("generateOvhSdxlImage") && !app.includes("Promise.any(candidates)"), "Live app must prioritize Cloudflare and verified free providers sequentially");
      assert.ok(app.includes("queuedUntil") && app.includes("queuedAttempt") && app.includes("در صف رایگان Pollinations"), "Live app must wait for the free provider cooldown and retry transient errors");
      assert.ok(app.includes("const retrySeconds = Number(retryHeader)") && app.includes("failure.retryAfter = retryHeader || String(Math.ceil(delay / 1000))"), "Live app must honor upstream Retry-After values for transient errors");
      assert.ok(app.includes("cloudflare_generate") && app.includes("@cf/black-forest-labs/flux-1-schnell") && app.includes("Pollinations Classic"), "Cloudflare FLUX.1 Schnell and Pollinations Classic must be available");
      assert.ok(app.includes("controlField(\"Command · فرمان به CORA\", \"command\"") && app.includes("controlArea(\"Prompt · موضوع و جزئیات تصویر\", \"prompt\""), "Image workspace must separate command and visual prompt");
      assert.ok(app.includes("controlSelect(\"تعداد خروجی\", \"count\"") && app.includes("controlSelect(\"موتور تولید تصویر\", \"engine\""), "Image workspace must support quantity and optional manual engine selection");
      assert.ok(app.includes("Pollinations Classic") && app.includes("image.pollinations.ai/prompt/") && app.includes("768 / Math.max(requestedWidth, requestedHeight)") && app.includes("Date.now() - lastSuccess < 45000") && app.includes("for (const candidate of candidates)") && !app.includes("Promise.any(candidates)") && !app.includes('url.searchParams.set("model", "flux")'), "Pollinations Classic must use the anonymous Sana route, its 768px cap, and 45-second free limit");
      assert.ok(app.indexOf('name: "Cloudflare Workers AI · FLUX.1 Schnell"') < app.indexOf('name: "Pollinations"'), "Cloudflare Workers AI must be the first configured provider");
      assert.ok(app.includes("async function cancelHordeRequest") && app.includes("Number(check.wait_time || 0) > 300") && app.includes('imageApi("cancel"'), "Long anonymous Horde queues must be cancelled automatically");
      assert.ok(app.includes("Gemini متصل‌شده به Iridiumplan") || app.includes("Gemini متصل‌شده"), "Gemini-connected prompt interpretation must be surfaced in the image workspace");
      assert.ok(app.includes("async function upscaleImageLocally") && app.includes("تا 3072px · بزرگ‌نمایی محلی"), "Higher output size must use the disclosed local resize");
      assert.ok(app.includes("IMAGE_STORAGE_FAILED") && app.includes("/storage/v1/object/cora-generated/"), "Generated images must be saved in the authenticated owner bucket");
      assert.ok(!app.includes('imageApi("refine_submit"') && !app.includes('imageApi("upscale_submit"') && !app.includes('controlSelect("بازسازی اضافی"'), "The UI must not call unavailable AI refinement or paid upscaling actions");
      assert.ok(studio.includes('data-act="enhance-image"') && studio.includes("async function enhanceShotImage(index=n)") && studio.includes('imageSmoothingQuality="high"') && studio.includes('/storage/v1/object/cora-generated/') && studio.includes('method:"POST"') && studio.includes('method:"local-resample"'), "Storyboard enhancement must be local-only");
      assert.ok(studio.includes("PANEL_SEQUENCE_FAILED") && !studio.includes('imageCall("upscale_submit"'), "Storyboard must not silently replace a failed exact sequence with one image or paid upscale");
      console.log("LIVE_CORA_IMAGE_GENERATOR_OK", JSON.stringify({ app: 200, studio: 200, primary: "Cloudflare Workers AI · FLUX.1 Schnell", fallback: "Pollinations Classic then anonymous AI Horde", exactPanels: true, localResize: true, providerRequests: "covered by semantic verification" }));
      return;
    } catch (error) {
      lastError = error.message;
      if (/Live index\.html must return HTTP 200|Live app\.js must return HTTP 200|Live CORA Video Studio must return HTTP 200|Pages must publish CORA image engine build v54 or newer|Live app must prioritize free providers sequentially and retain automatic fallback|Live app must honor upstream Retry-After values for transient errors|Pages must reference the current storyboard build|Pages must load the current 3D particle-face rig/.test(lastError)) {
        await sleep(5000);
        continue;
      }
      throw error;
    }
  }
  throw new Error(lastError);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
