// Verify the deployed CORA image pipeline and its no-key free fallback.
const assert = require("node:assert/strict");

const base = "https://illuminer77.github.io/iridiumplan-command-center/";
const deadline = Date.now() + 120000;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function verifyPollinationsFallback() {
  const prompt = "CORA free fallback smoke test, one blue glass bird on a clean white background";
  const url = "https://image.pollinations.ai/prompt/" + encodeURIComponent(prompt) + "?width=768&height=768&seed=638301";
  let response = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    response = await fetch(url, {
      headers: { Accept: "image/jpeg,image/png,image/webp" },
      signal: AbortSignal.timeout(60000),
      redirect: "follow"
    });
    if (response.status === 402) {
      const refusal = await response.json().catch(() => ({}));
      const code = refusal.code || refusal.error?.code || "";
      assert.equal(code, "FREE_LIMIT", "Pollinations must return its documented free-tier limit, not a payment/API-key error");
      assert.ok(Number(response.headers.get("retry-after")) > 0, "Free-tier limit must include Retry-After");
      return { status: 402, freeLimit: true, retryAfter: response.headers.get("retry-after") };
    }
    if ([429, 502, 503, 504].includes(response.status) && attempt < 2) {
      const raw = Number(response.headers.get("retry-after"));
      await sleep(Math.max(45000, Math.min(90000, raw > 0 ? raw * 1000 : 45000)));
      continue;
    }
    break;
  }
  assert.ok(response && response.ok, "Pollinations fallback must return an image or its documented free-tier 402 (HTTP " + (response && response.status) + ")");
  const contentType = (response.headers.get("content-type") || "").split(";")[0].toLowerCase();
  assert.ok(contentType.startsWith("image/"), "Fallback provider must return image bytes");
  const cors = response.headers.get("access-control-allow-origin");
  assert.ok(cors === "*" || cors === "https://illuminer77.github.io", "Fallback provider must allow browser CORS");
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.ok(bytes.length > 10000, "Generated image must contain real image data");
  const valid = (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) ||
    (bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) ||
    (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP");
  assert.ok(valid, "Fallback image must have a valid JPEG, PNG, or WebP signature");
  return { status: response.status, contentType, bytes: bytes.length, cors };
}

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
      assert.ok(html.includes("app.js?v=20261228-ovh-hybrid-fallback-v14"), "Pages must reference the current OVH SDXL app build");
      assert.ok(html.includes("cora-video-studio.js?v=20261228-panel-fallback-guard-v2"), "Pages must reference the current storyboard build");
      assert.ok(html.includes('id="imageGeneratorButton"'), "Live UI must expose Image Generator");
      assert.ok(app.includes("async function prepareImagePlan") && app.includes("async function generatePanelComposite") && app.includes("composePanelBlobs"), "Live app must validate and compose exact-count independent stages");
      assert.ok(app.includes("async function generateOvhSdxlImage") && app.includes("async function generateFreeImage"), "Live app must use a free primary provider with fallback");
      assert.ok(app.includes("oai.endpoints.kepler.ai.cloud.ovh.net") && app.includes("stable-diffusion-xl-base-v10") && app.includes("cora.ovh.sdxl.last"), "OVH anonymous SDXL must be the primary image provider");
      assert.ok(app.includes("Pollinations Classic") && app.includes("image.pollinations.ai/prompt/"), "Pollinations Classic must remain the no-key fallback");
      assert.ok(app.includes("async function upscaleImageLocally") && app.includes("تا 3072px · بزرگ‌نمایی محلی"), "Higher output size must use the disclosed local resize");
      assert.ok(app.includes("IMAGE_STORAGE_FAILED") && app.includes("/storage/v1/object/cora-generated/"), "Generated images must be saved in the authenticated owner bucket");
      assert.ok(!app.includes('imageApi("refine_submit"') && !app.includes('imageApi("upscale_submit"') && !app.includes('controlSelect("بازسازی اضافی"'), "The UI must not call unavailable AI refinement or paid upscaling actions");
      assert.ok(studio.includes('data-act="enhance-image"') && studio.includes("async function enhanceShotImage(index=n)") && studio.includes('imageSmoothingQuality="high"') && studio.includes('storage.upload(storagePath,blob') && studio.includes('method:"local-resample"'), "Storyboard enhancement must be local-only");
      assert.ok(studio.includes("PANEL_SEQUENCE_FAILED") && !studio.includes('imageCall("upscale_submit"'), "Storyboard must not silently replace a failed exact sequence with one image or paid upscale");
      const fallback = await verifyPollinationsFallback();
      console.log("LIVE_CORA_IMAGE_GENERATOR_OK", JSON.stringify({ app: 200, studio: 200, primary: "OVHcloud anonymous SDXL", fallback: "Pollinations Classic", fallbackResult: fallback, exactPanels: true, localResize: true }));
      return;
    } catch (error) {
      lastError = error.message;
      if (/Live index\.html must return HTTP 200|Live app\.js must return HTTP 200|Live CORA Video Studio must return HTTP 200/.test(lastError)) {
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
