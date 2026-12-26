const assert = require("node:assert/strict");

(async () => {
  const response = await fetch("https://aihorde.net/api/v2/generate/async", {
    method: "POST",
    headers: {
      apikey: "0000000000",
      "Client-Agent": "Iridiumplan-CORA:1.1:anonymous-free-image-dry-run",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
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
    }),
    signal: AbortSignal.timeout(45000)
  });
  const data = await response.json().catch(() => ({}));
  assert.equal(response.status, 200, "Anonymous AI Horde dry-run must accept the free image request: " + JSON.stringify(data));
  assert.ok(data.resolved && data.resolved.params, "AI Horde must return resolved image parameters");
  const { width, height } = data.resolved.params;
  assert.ok(Number.isInteger(width) && Number.isInteger(height), "Resolved dimensions must be numeric");
  assert.ok(width >= 512 && height >= 512 && width <= 1024 && height <= 1024, "Resolved free dimensions must remain within the 512–1024px anonymous tier");
  console.log("AI_HORDE_ANONYMOUS_IMAGE_DRY_RUN_OK", JSON.stringify({ width, height, kudos_quote: data.kudos ?? null, no_job_created: true }));
})().catch(error => {
  console.error(error);
  process.exit(1);
});
