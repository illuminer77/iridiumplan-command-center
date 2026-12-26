const assert = require("node:assert/strict");

(async () => {
  const modelResponse = await fetch("https://aihorde.net/api/v2/status/models", { headers: { "Client-Agent": "Iridiumplan-CORA:1.1:anonymous-free-image-dry-run" } });
  const liveModels = modelResponse.ok ? await modelResponse.json().catch(() => []) : [];
  const preferred = ["Realistic Vision", "Deliberate 3.0", "Juggernaut XL"];
  let selectedModels = preferred.map(name => liveModels.find(model => model.name === name && Number(model.count || 0) > 0)).filter(Boolean).sort((a,b) => Number(a.eta || 0) - Number(b.eta || 0)).map(model => model.name);
  if (!selectedModels.length) selectedModels = liveModels.filter(model => Number(model.count || 0) > 0 && !/(nsfw|hentai|pony|uncensored|adult)/i.test(String(model.name || ""))).sort((a,b) => Number(a.eta || 999999) - Number(b.eta || 999999)).slice(0,5).map(model => model.name);
  const payload = {
    prompt: "Cinematic storyboard test frame, an empty atmospheric film set, no text.",
    params: { width: 1024, height: 576, steps: 20, cfg_scale: 7, n: 1, sampler_name: "k_euler", karras: true },
    nsfw: false,
    censor_nsfw: true,
    trusted_workers: false,
    r2: true,
    replacement_filter: true,
    slow_workers: true,
    allow_downgrade: true,
    dry_run: true
  };
  if (selectedModels.length) payload.models = selectedModels;
  const response = await fetch("https://aihorde.net/api/v2/generate/async", {
    method: "POST",
    headers: {
      apikey: "0000000000",
      "Client-Agent": "Iridiumplan-CORA:1.1:anonymous-free-image-dry-run",
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(45000)
  });
  const data = await response.json().catch(() => ({}));
  assert.equal(response.status, 200, "Anonymous AI Horde dry-run must accept the free image request: " + JSON.stringify(data));
  assert.ok(data.resolved && data.resolved.params, "AI Horde must return resolved image parameters");
  const { width, height } = data.resolved.params;
  assert.ok(Number.isInteger(width) && Number.isInteger(height), "Resolved dimensions must be numeric");
  assert.ok(width >= 512 && height >= 512 && width <= 1024 && height <= 1024, "Resolved free dimensions must remain within the 512–1024px anonymous tier");
  console.log("AI_HORDE_ANONYMOUS_IMAGE_DRY_RUN_OK", JSON.stringify({ width, height, models: data.resolved.models || selectedModels, kudos_quote: data.kudos ?? null, no_job_created: true }));
})().catch(error => {
  console.error(error);
  process.exit(1);
});
