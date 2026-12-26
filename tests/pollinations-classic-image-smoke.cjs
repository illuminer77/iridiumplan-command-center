const assert = require("node:assert/strict");
const fs = require("node:fs/promises");

(async () => {
  const nonce = Date.now() + "-" + Math.random().toString(36).slice(2);
  const prompt = "cinematic storyboard frame, futuristic city street at dawn, realistic atmospheric lighting, wide composition, no text, unique generation " + nonce;
  const url = "https://image.pollinations.ai/prompt/" + encodeURIComponent(prompt) + "?model=flux&width=768&height=432&seed=771984&enhance=true&nologo=true";
  const response = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(120000) });
  assert.equal(response.status, 200, "Pollinations classic free image endpoint must return HTTP 200");
  assert.match(response.headers.get("content-type") || "", /^image\//i, "Pollinations must return image bytes");
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.ok(bytes.length > 10000, "Pollinations image must contain a real image payload");
  await fs.writeFile("pollinations-classic-smoke.bin", bytes);
  console.log("POLLINATIONS_FLUX_IMAGE_OK", JSON.stringify({
    bytes: bytes.length,
    content_type: response.headers.get("content-type"),
    final_host: new URL(response.url).host,
    width: 768,
    height: 432,
    auth_required: false,
    cache: response.headers.get("x-cache"),
    auth_status: response.headers.get("x-auth-status")
  }));
})().catch(error => {
  console.error(error);
  process.exit(1);
});
