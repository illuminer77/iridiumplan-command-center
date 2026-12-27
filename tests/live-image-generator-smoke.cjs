// Final verification after the current Pages deployment.
const assert = require("node:assert/strict");

const base = "https://illuminer77.github.io/iridiumplan-command-center/";
const deadline = Date.now() + 120000;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function verifyFreeImageProvider() {
  let response = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const prompt = "CORA live integration test, a single blue glass bird on a clean white background";
    const url = "https://image.pollinations.ai/prompt/" + encodeURIComponent(prompt) +
      "?width=768&height=768&seed=" + (638300 + attempt) + "";
    response = await fetch(url, {
      headers: { Accept: "image/jpeg,image/png,image/webp" },
      signal: AbortSignal.timeout(60000),
      redirect: "follow"
    });
    if ([402, 429, 502, 503, 504].includes(response.status) && attempt < 2) {
      const raw = Number(response.headers.get("retry-after"));
      const seconds = Number.isFinite(raw) && raw > 0 ? raw : (response.status === 429 ? 45 : 10);
      await new Promise(resolve => setTimeout(resolve, Math.max(2, Math.min(45, seconds)) * 1000));
      continue;
    }
    break;
  }
  assert.ok(response && response.ok, "Pollinations Classic must return an image without API key (HTTP " + (response && response.status) + ")");
  const contentType = (response.headers.get("content-type") || "").split(";")[0].toLowerCase();
  assert.ok(contentType.startsWith("image/"), "Free provider must return an image content type");
  const cors = response.headers.get("access-control-allow-origin");
  assert.ok(cors === "*" || cors === "https://illuminer77.github.io", "Free provider must allow browser CORS");
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.ok(bytes.length > 1000, "Generated image must contain real image data");
  const valid = (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) ||
    (bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) ||
    (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP");
  assert.ok(valid, "Generated response must have a valid JPEG, PNG, or WebP signature");
  return { status: response.status, contentType, bytes: bytes.length, model: response.headers.get("x-model-used"), cors };
}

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
    assert.ok(app.includes('code === "FREE_LIMIT"') && app.includes('response.headers.get("retry-after")'), "Pollinations 402 must recognize both JSON FREE_LIMIT and image-card Retry-After responses");
      assert.ok(app.includes("window.CoraImageEngine") && app.includes("image.pollinations.ai/prompt/"), "Live app must generate directly from the browser using the free no-key image endpoint");
      assert.ok(app.includes("IMAGE_STORAGE_FAILED") && app.includes("/storage/v1/object/cora-generated/"), "Live app must store generated images in the authenticated owner bucket");
      assert.ok(!app.includes("preferHorde") && !app.includes("cora.image.providerPriority"), "Live Image Generator must issue one provider request without stale retries");
      assert.ok(studio.includes('data-act="enhance-image"') && studio.includes("async function enhanceShotImage(index=n)") && studio.includes('imageSmoothingQuality="high"') && studio.includes('storage.upload(storagePath,blob') && studio.includes('method:"local-resample"'), "Storyboard must expose local high-quality resize without paid AI upscaling");
      assert.ok(!studio.includes('imageCall("upscale_submit"') && !studio.includes('imageCall("upscale_status"'), "Storyboard must not call the unavailable AI upscaler");
      assert.ok(studio.includes("if(fromBatch)throw e") && studio.includes("let batchError=null"), "Storyboard batch generation must stop honestly on a failed free-provider fallback");
      assert.ok(html.includes("cora-video-studio.js?v=20261228-panel-fallback-guard-v2"), "Live HTML must bust the Video Studio script cache");
      assert.ok(html.includes("app.js?v=20261228-exact-stage-composite-v12"), "Live HTML must serve the exact-panel prompt compiler version");
      assert.ok(app.includes('imageApi("interpret_prompt"') && app.includes("Kilo Gateway") && app.includes("اطلاعات شخصی یا محرمانه وارد نکن"), "Live app must use and disclose the free semantic prompt interpreter");
      assert.ok(app.includes("async function prepareImagePlan") && app.includes("async function generatePanelComposite") && app.includes("composePanelBlobs"), "Live app must build exact-count sequences from independent images");
      assert.ok(app.includes("async function upscaleImageLocally") && app.includes("تا 3072px · بزرگ‌نمایی محلی"), "Live app must offer only the disclosed local resize option");
      assert.ok(app.includes("oai.endpoints.kepler.ai.cloud.ovh.net") && app.includes("stable-diffusion-xl-base-v10") && app.includes("cora.ovh.sdxl.last"), "Live app must use anonymous OVH SDXL as its primary image provider");
      assert.ok(!app.includes('imageApi("refine_submit"') && !app.includes('imageApi("upscale_submit"') && !app.includes('controlSelect("بازسازی اضافی"'), "Live app must not expose unavailable AI refinement calls");
      assert.ok(studio.includes("async function generateAllShotImages()") && studio.includes("batchBusy=true"), "Storyboard must support sequential batch generation");
      assert.ok(studio.includes("window.CoraImageEngine.generate"), "Storyboard must use the same direct free browser image engine");
      const provider = await verifyFreeImageProvider();
      // The Classic endpoint does not consistently expose x-model-used; do not
      // fail a real image smoke test solely because this optional header is absent.
      assert.ok(provider.status === 200 && provider.contentType.startsWith("image/") && provider.bytes > 1000, "The free no-key provider must return valid image bytes");
      console.log("LIVE_IMAGE_PROVIDER_OK", JSON.stringify(provider));
      console.log("LIVE_IMAGE_GENERATOR_OK", JSON.stringify({ attempt, html: htmlResponse.status, app: appResponse.status, studio: studioResponse.status }));
      return;
    } catch (error) {
      lastError = error.message || String(error);
      console.log("Waiting for GitHub Pages update:", lastError);
      await sleep(6000);
    }
  }
  throw new Error("Live Image Generator verification failed after 120 seconds: " + lastError);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
