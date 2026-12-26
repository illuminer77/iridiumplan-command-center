const assert = require("node:assert/strict");
const fs = require("node:fs/promises");

const api = "https://aihorde.net/api/v2";
const headers = {
  apikey: "0000000000",
  "Client-Agent": "Iridiumplan-CORA:1.1:anonymous-free-image-smoke",
  "Content-Type": "application/json"
};

(async () => {
  const submitted = await fetch(api + "/generate/async", {
    method: "POST",
    headers,
    body: JSON.stringify({
      prompt: "Cinematic storyboard test frame, a quiet futuristic film set at dawn, realistic lighting, no text.",
      params: { width: 1024, height: 576, steps: 20, cfg_scale: 7, n: 1, sampler_name: "k_euler", karras: true },
      nsfw: false,
      censor_nsfw: true,
      trusted_workers: false,
      r2: true,
      replacement_filter: true,
      slow_workers: true,
      allow_downgrade: true,
      dry_run: false
    }),
    signal: AbortSignal.timeout(45000)
  });
  const job = await submitted.json().catch(() => ({}));
  assert.equal(submitted.status, 202, "Anonymous free image request must be accepted: " + JSON.stringify(job));
  assert.ok(job.id, "AI Horde must return a generation job id");

  const deadline = Date.now() + 240000;
  let generation = null;
  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 5000));
    const response = await fetch(api + "/generate/status/" + encodeURIComponent(job.id), {
      headers: { apikey: "0000000000", "Client-Agent": headers["Client-Agent"] },
      signal: AbortSignal.timeout(20000)
    });
    const status = await response.json().catch(() => ({}));
    assert.equal(response.status, 200, "AI Horde status lookup must succeed: " + JSON.stringify(status));
    if (Array.isArray(status.generations) && status.generations.length) {
      generation = status.generations[0];
      break;
    }
    assert.equal(status.faulted, false, "AI Horde must not fault the anonymous image request");
  }
  assert.ok(generation && generation.img, "AI Horde must return a completed image within four minutes");
  const imageResponse = await fetch(generation.img, { signal: AbortSignal.timeout(30000) });
  assert.equal(imageResponse.status, 200, "Generated image URL must be downloadable");
  assert.match(imageResponse.headers.get("content-type") || "", /^image\//i, "Generated output must be an image");
  const bytes = Buffer.from(await imageResponse.arrayBuffer());
  assert.ok(bytes.length > 1000, "Generated image must contain real image data");
  await fs.writeFile("cora-image-smoke.png", bytes);
  console.log("AI_HORDE_ANONYMOUS_IMAGE_GENERATION_OK", JSON.stringify({
    bytes: bytes.length,
    content_type: imageResponse.headers.get("content-type"),
    worker: generation.worker_name || null,
    model: generation.model || null,
    image_host: new URL(generation.img).host
  }));
})().catch(error => {
  console.error(error);
  process.exit(1);
});
