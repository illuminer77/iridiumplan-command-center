const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const cases = [
  { id: "portrait", prompt: "Photorealistic close-up portrait of one adult woman, fully visible recognizable face, black hair, brown eyes, realistic skin texture, natural soft daylight, neutral simple background, anatomically natural proportions." },
  { id: "bicycle", prompt: "A single classic red bicycle parked on a wet Tokyo street at night, neon reflections on rain-slick pavement, realistic bicycle frame and wheels, cinematic urban photography, clear recognizable subject." }
];
(async () => {
  const out = path.join(process.cwd(), "ovh-sdxl-samples");
  await fs.mkdir(out, { recursive: true });
  const results = [];
  for (let i = 0; i < cases.length; i++) {
    if (i) await sleep(31000);
    const item = cases[i];
    const response = await fetch("https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/images/generations", {
      method: "POST",
      headers: { "content-type": "application/json", "accept": "application/json" },
      body: JSON.stringify({ model: "stable-diffusion-xl-base-v10", prompt: item.prompt, size: "1024x1024", n: 1, response_format: "b64_json" }),
      signal: AbortSignal.timeout(120000)
    });
    const raw = await response.text();
    assert.equal(response.status, 200, "OVH anonymous SDXL HTTP " + response.status + ": " + raw.slice(0, 700));
    const payload = JSON.parse(raw);
    const encoded = payload.data?.[0]?.b64_json;
    assert.ok(encoded, "No base64 image for " + item.id);
    const bytes = Buffer.from(encoded, "base64");
    assert.ok(bytes.length > 10000);
    await fs.writeFile(path.join(out, item.id + ".png"), bytes);
    results.push({ id: item.id, prompt: item.prompt, bytes: bytes.length, model: payload.model || "stable-diffusion-xl-base-v10" });
    console.log("OVH_SDXL_CASE_OK", JSON.stringify(results.at(-1)));
  }
  await fs.writeFile(path.join(out, "results.json"), JSON.stringify(results, null, 2));
})().catch(error => { console.error(error); process.exit(1); });
