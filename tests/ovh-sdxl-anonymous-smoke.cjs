const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const prompt = "Educational natural-history infographic showing exactly seven distinct numbered panels of the butterfly life cycle, arranged as four panels in the top row and three in the bottom row. Panel 1 eggs on a leaf; panel 2 tiny caterpillar hatching; panel 3 young caterpillar eating a leaf; panel 4 fully grown caterpillar; panel 5 green chrysalis hanging from a branch; panel 6 adult butterfly emerging from the chrysalis; panel 7 fully formed butterfly with wings open. Each panel shows one complete, recognizable, different stage in the correct order. Clear white background, visible panel borders, large numbers 1 to 7, scientifically accurate illustrations. Exactly seven panels only: no 3-by-3 grid, no extra or duplicate panels, no flowers replacing the butterfly stages.";
(async () => {
  const response = await fetch("https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/images/generations", {
    method: "POST",
    headers: { "content-type": "application/json", "accept": "application/json" },
    body: JSON.stringify({ model: "stable-diffusion-xl-base-v10", prompt, size: "1024x1024", n: 1, response_format: "b64_json" }),
    signal: AbortSignal.timeout(120000)
  });
  const raw = await response.text();
  assert.equal(response.status, 200, "OVH anonymous SDXL HTTP " + response.status + ": " + raw.slice(0, 1000));
  const result = JSON.parse(raw);
  const encoded = result.data?.[0]?.b64_json;
  assert.ok(encoded, "OVH SDXL did not return b64_json");
  const bytes = Buffer.from(encoded, "base64");
  assert.ok(bytes.length > 10000, "OVH SDXL output is too small");
  const out = path.join(process.cwd(), "ovh-sdxl-artifacts");
  await fs.mkdir(out, { recursive: true });
  await fs.writeFile(path.join(out, "butterfly-seven-stages.png"), bytes);
  await fs.writeFile(path.join(out, "result.json"), JSON.stringify({ prompt, model: result.model || "stable-diffusion-xl-base-v10", bytes: bytes.length, auth: "anonymous" }, null, 2));
  console.log("OVH_ANONYMOUS_SDXL_OK", JSON.stringify({ model: result.model || "stable-diffusion-xl-base-v10", bytes: bytes.length, auth: "anonymous" }));
})().catch(error => { console.error(error); process.exit(1); });
