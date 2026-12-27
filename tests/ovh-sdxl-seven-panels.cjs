const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const stages = [
  ["Eggs", "A single small cluster of pale yellow butterfly eggs attached to the underside of one fresh green leaf, close-up macro natural-history illustration, centered on a clean white background, one subject only."],
  ["Hatching", "One tiny newly hatched butterfly caterpillar emerging beside a small eggshell on a fresh green leaf, close-up natural-history illustration, centered on a clean white background, one subject only."],
  ["Young caterpillar", "One small green butterfly caterpillar eating the edge of a fresh leaf, clear side view, close-up natural-history illustration, centered on a clean white background, one subject only."],
  ["Grown caterpillar", "One fully grown green striped butterfly caterpillar resting on a fresh leaf, clear side view, detailed natural-history illustration, centered on a clean white background, one subject only."],
  ["Chrysalis", "One green butterfly chrysalis hanging vertically from a thin twig, detailed close-up natural-history illustration, centered on a clean white background, one subject only."],
  ["Emerging", "One adult butterfly emerging from its green chrysalis, wings partly unfolded and body clearly visible, detailed natural-history illustration, centered on a clean white background, one subject only."],
  ["Adult butterfly", "One fully formed orange and black monarch butterfly with both wings open, detailed wing patterns, clear side view, natural-history illustration, centered on a clean white background, one subject only."]
];
const headers = { "content-type": "application/json", "accept": "application/json" };
const endpoint = "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/images/generations";
(async () => {
  const out = path.join(process.cwd(), "ovh-seven-panel-artifacts");
  await fs.mkdir(out, { recursive: true });
  const results = [];
  for (let i = 0; i < stages.length; i++) {
    if (i > 0) await sleep(31000);
    const [label, prompt] = stages[i];
    let response, raw;
    for (let attempt = 1; attempt <= 3; attempt++) {
      response = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({ model: "stable-diffusion-xl-base-v10", prompt, size: "1024x1024", n: 1, response_format: "b64_json" }),
        signal: AbortSignal.timeout(120000)
      });
      raw = await response.text();
      if (response.status === 200) break;
      if (response.status === 429 && attempt < 3) {
        const retry = Number(response.headers.get("retry-after")) || 70;
        await sleep(Math.max(70000, Math.min(90000, retry * 1000)));
        continue;
      }
      throw new Error("OVH SDXL stage " + (i + 1) + " HTTP " + response.status + ": " + raw.slice(0, 700));
    }
    assert.equal(response.status, 200);
    const payload = JSON.parse(raw);
    const encoded = payload.data?.[0]?.b64_json;
    assert.ok(encoded, "No image returned for stage " + (i + 1));
    const bytes = Buffer.from(encoded, "base64");
    assert.ok(bytes.length > 10000);
    const filename = String(i + 1).padStart(2, "0") + "-" + label.toLowerCase().replace(/\s+/g, "-") + ".png";
    await fs.writeFile(path.join(out, filename), bytes);
    results.push({ number: i + 1, label, prompt, file: filename, bytes: bytes.length });
    console.log("OVH_STAGE_PANEL_OK", JSON.stringify(results.at(-1)));
  }
  await fs.writeFile(path.join(out, "stages.json"), JSON.stringify(results, null, 2));
})().catch(error => { console.error(error); process.exit(1); });
