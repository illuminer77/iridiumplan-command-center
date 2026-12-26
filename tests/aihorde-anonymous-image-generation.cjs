const assert = require("node:assert/strict");
const fs = require("node:fs/promises");

const api = "https://aihorde.net/api/v2";
const headers = {
  apikey: "0000000000",
  "Client-Agent": "Iridiumplan-CORA:1.1:anonymous-free-image-smoke",
  "Content-Type": "application/json"
};

(async () => {
  const modelResponse = await fetch(api + "/status/models", { headers: { "Client-Agent": headers["Client-Agent"] } });
  const liveModels = modelResponse.ok ? await modelResponse.json().catch(() => []) : [];
  const preferred = ["Realistic Vision", "Deliberate 3.0", "Juggernaut XL"];
  const selectedModels = preferred.map(name => liveModels.find(model => model.name === name && Number(model.count || 0) > 0)).filter(Boolean).sort((a,b) => Number(a.eta || 0) - Number(b.eta || 0)).map(model => model.name);
  const payload = {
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
  };
  if (selectedModels.length) payload.models = selectedModels;
  const submitted = await fetch(api + "/generate/async", {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(45000)
  });
  const job = await submitted.json().catch(() => ({}));
  assert.equal(submitted.status, 202, "Anonymous free image request must be accepted: " + JSON.stringify(job));
  assert.ok(job.id, "AI Horde must return a generation job id");

  console.log("AI_HORDE_JOB_ACCEPTED", JSON.stringify({ id: job.id, models: selectedModels }));
  const deadline = Date.now() + 300000;
  let generation = null;
  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 9000));
    const checkResponse = await fetch(api + "/generate/check/" + encodeURIComponent(job.id), {
      headers: { apikey: "0000000000", "Client-Agent": headers["Client-Agent"] },
      signal: AbortSignal.timeout(20000)
    });
    const check = await checkResponse.json().catch(() => ({}));
    assert.equal(checkResponse.status, 200, "AI Horde check lookup must succeed: " + JSON.stringify(check));
    assert.equal(check.faulted, false, "AI Horde must not fault the anonymous image request");
    if (check.done || Number(check.finished || 0) > 0) {
      let response, status;
      for (let retry = 0; retry < 3; retry++) {
        response = await fetch(api + "/generate/status/" + encodeURIComponent(job.id), {
          headers: { apikey: "0000000000", "Client-Agent": headers["Client-Agent"] },
          signal: AbortSignal.timeout(20000)
        });
        status = await response.json().catch(() => ({}));
        if (response.status !== 429) break;
        await new Promise(resolve => setTimeout(resolve, 10000));
      }
      assert.equal(response.status, 200, "AI Horde result lookup must succeed: " + JSON.stringify(status));
      generation = Array.isArray(status.generations) ? status.generations[0] : null;
      break;
    }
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
