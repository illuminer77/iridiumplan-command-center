const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const headers = {
  apikey: "0000000000",
  "Client-Agent": "Iridiumplan-CORA:1.2:free-stage-fidelity-test",
  "Content-Type": "application/json",
  accept: "application/json"
};
const prompt = "A precise educational infographic of the butterfly life cycle. Show exactly seven and only seven distinct numbered panels in one landscape composition, arranged four panels across the top row and three across the bottom row. Panel 1: eggs on a leaf. Panel 2: a tiny caterpillar hatching. Panel 3: a young caterpillar eating a leaf. Panel 4: a fully grown caterpillar. Panel 5: a green chrysalis hanging from a branch. Panel 6: an adult butterfly emerging from the chrysalis. Panel 7: a fully formed butterfly with wings open. Each panel must show one complete, clearly recognizable, different stage in the correct order. White background, clear panel borders, large numbers 1 through 7, simple scientifically accurate natural-history illustration. No extra panels, no 3-by-3 grid, no duplicate stages, no flowers replacing butterflies.";
const base = "https://aihorde.net/api/v2";
const payload = {
  prompt,
  models: ["stable_diffusion"],
  params: { width: 768, height: 576, steps: 24, cfg_scale: 6, n: 1, sampler_name: "k_euler", karras: true },
  nsfw: false,
  censor_nsfw: true,
  trusted_workers: false,
  r2: true,
  shared: true,
  replacement_filter: false,
  slow_workers: true,
  allow_downgrade: true,
  dry_run: true
};
(async () => {
  const quoteResponse = await fetch(base + "/generate/async", { method: "POST", headers, body: JSON.stringify(payload), signal: AbortSignal.timeout(25000) });
  const quote = await quoteResponse.json().catch(() => ({}));
  assert.equal(quoteResponse.status, 200, "AI Horde dry-run quote failed: " + JSON.stringify(quote).slice(0, 500));
  assert.equal(Number(quote.kudos), 0, "AI Horde image request is not free; no job was submitted. Quote=" + quote.kudos);
  console.log("AI_HORDE_ZERO_KUDOS_OK", JSON.stringify({ kudos: quote.kudos, model: quote.model || "stable_diffusion", width: 768, height: 576 }));
  const submitResponse = await fetch(base + "/generate/async", { method: "POST", headers, body: JSON.stringify({ ...payload, dry_run: false }), signal: AbortSignal.timeout(30000) });
  const job = await submitResponse.json().catch(() => ({}));
  assert.equal(submitResponse.status, 202, "AI Horde submit failed: " + JSON.stringify(job).slice(0, 500));
  assert.ok(job.id, "AI Horde did not return a job id");
  console.log("AI_HORDE_JOB_SUBMITTED", JSON.stringify({ id: job.id, kudos: job.kudos ?? 0 }));
  const deadline = Date.now() + 10 * 60 * 1000;
  let status = null;
  while (Date.now() < deadline) {
    await sleep(10000);
    const response = await fetch(base + "/generate/check/" + encodeURIComponent(job.id), { headers, signal: AbortSignal.timeout(20000) });
    assert.equal(response.status, 200, "AI Horde check failed HTTP " + response.status);
    status = await response.json();
    console.log("AI_HORDE_QUEUE", JSON.stringify({ done: status.done, waiting: status.waiting, processing: status.processing, wait_time: status.wait_time, queue_position: status.queue_position, faulted: status.faulted }));
    if (status.faulted) throw new Error("AI Horde image job faulted");
    if (status.done || Number(status.finished) > 0) break;
  }
  assert.ok(status && (status.done || Number(status.finished) > 0), "AI Horde image job did not finish within ten minutes");
  const statusResponse = await fetch(base + "/generate/status/" + encodeURIComponent(job.id), { headers, signal: AbortSignal.timeout(25000) });
  assert.equal(statusResponse.status, 200, "AI Horde status failed");
  const completed = await statusResponse.json();
  const generation = completed.generations?.[0];
  assert.ok(generation?.img, "AI Horde completed without an image URL");
  const imageResponse = await fetch(generation.img, { redirect: "follow", signal: AbortSignal.timeout(60000) });
  assert.equal(imageResponse.status, 200, "AI Horde image download failed HTTP " + imageResponse.status);
  const type = (imageResponse.headers.get("content-type") || "").split(";")[0].toLowerCase();
  assert.ok(type.startsWith("image/"), "AI Horde output is not an image");
  const bytes = Buffer.from(await imageResponse.arrayBuffer());
  assert.ok(bytes.length > 10000, "AI Horde output is too small");
  const out = path.join(process.cwd(), "aihorde-stage-artifacts");
  await fs.mkdir(out, { recursive: true });
  const ext = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
  await fs.writeFile(path.join(out, "butterfly-seven-stages." + ext), bytes);
  await fs.writeFile(path.join(out, "result.json"), JSON.stringify({ prompt, image_url: generation.img, model: generation.model, worker: generation.worker_name, seed: generation.seed, kudos: 0, bytes: bytes.length, content_type: type }, null, 2));
  console.log("AI_HORDE_STAGE_IMAGE_OK", JSON.stringify({ model: generation.model, worker: generation.worker_name, seed: generation.seed, bytes: bytes.length, content_type: type }));
})().catch(error => {
  console.error(error);
  process.exit(1);
});
