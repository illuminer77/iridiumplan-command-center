const assert = require("node:assert/strict");
const fs = require("node:fs/promises");

(async () => {
  const nonce = Date.now() + "-" + Math.random().toString(36).slice(2);
  const prompt = "cinematic storyboard frame, futuristic city street at dawn, realistic atmospheric lighting, wide composition, no text, unique generation " + nonce;
  const url = "https://image.pollinations.ai/prompt/" + encodeURIComponent(prompt) + "?width=768&height=432&seed=771984&nologo=true";
  let response;
  for (let attempt = 0; attempt < 3; attempt++) {
    response = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(30000) });
    if (response.ok || ![429, 502, 503, 504].includes(response.status) || attempt === 2) break;
    const retryAfter = Number(response.headers.get("retry-after") || 0);
    await new Promise(resolve => setTimeout(resolve, Math.min(8000, retryAfter > 0 ? retryAfter * 1000 : 2000 * (attempt + 1))));
  }
  assert.equal(response.status, 200, "Pollinations Classic no-key endpoint used by CORA must return HTTP 200 after bounded retries");
  assert.match(response.headers.get("content-type") || "", /^image\//i, "Pollinations must return image bytes");
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.ok(bytes.length > 10000, "Pollinations image must contain a real image payload");
  await fs.writeFile("pollinations-classic-smoke.jpg", bytes);
  console.log("POLLINATIONS_CLASSIC_IMAGE_OK", JSON.stringify({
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
