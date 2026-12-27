const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");

const endpoint = "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/images/generations";
const origin = "https://illuminer77.github.io";
const prompt = "Photorealistic close-up portrait of a single adult woman with black hair and brown eyes, natural skin texture, soft daylight, neutral background, one clear face, no text.";

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto("https://illuminer77.github.io/iridiumplan-command-center/", { waitUntil: "domcontentloaded", timeout: 60000 });
    const result = await page.evaluate(async ({ endpoint, prompt }) => {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({
          model: "stable-diffusion-xl-base-v10",
          prompt,
          size: "1024x1024",
          n: 1,
          response_format: "b64_json"
        })
      });
      const raw = await response.text();
      if (!response.ok) return { status: response.status, body: raw.slice(0, 1000) };
      const payload = JSON.parse(raw);
      return {
        status: response.status,
        model: payload.model || "stable-diffusion-xl-base-v10",
        contentType: response.headers.get("content-type"),
        image: payload.data?.[0]?.b64_json || ""
      };
    }, { endpoint, prompt });
    assert.equal(result.status, 200, "OVH anonymous browser request failed: " + JSON.stringify({ status: result.status, body: result.body }).slice(0, 1200));
    assert.ok(result.image, "OVH SDXL returned no image bytes through browser CORS");
    const bytes = Buffer.from(result.image, "base64");
    assert.ok(bytes.length > 10000, "OVH SDXL image payload is too small");
    assert.equal(bytes[0], 137, "OVH SDXL response must be a PNG image");
    assert.equal(bytes[1], 80);
    assert.equal(bytes[2], 78);
    assert.equal(bytes[3], 71);
    const out = path.join(process.cwd(), "ovh-sdxl-artifacts");
    await fs.mkdir(out, { recursive: true });
    await fs.writeFile(path.join(out, "cora-ovh-sdxl-anonymous.png"), bytes);
    await fs.writeFile(path.join(out, "result.json"), JSON.stringify({
      model: result.model,
      bytes: bytes.length,
      origin,
      authentication: "none",
      providerRateLimit: "2 anonymous requests per minute per IP and model"
    }, null, 2));
    console.log("OVH_ANONYMOUS_SDXL_BROWSER_OK", JSON.stringify({ model: result.model, bytes: bytes.length, auth: "none", browserCors: true }));
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
