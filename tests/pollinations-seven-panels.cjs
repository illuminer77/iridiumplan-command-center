const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const stages = [
  ["Eggs", "A single small cluster of pale yellow butterfly eggs attached to the underside of one fresh green leaf, close-up macro natural-history illustration, centered on a clean white background, one subject only, no text, no collage."],
  ["Hatching", "One tiny newly hatched butterfly caterpillar emerging beside a small eggshell on a fresh green leaf, close-up natural-history illustration, centered on a clean white background, one subject only, no text, no collage."],
  ["Young caterpillar", "One small green butterfly caterpillar eating the edge of a fresh leaf, clear side view, close-up natural-history illustration, centered on a clean white background, one subject only, no text, no collage."],
  ["Grown caterpillar", "One fully grown green striped butterfly caterpillar resting on a fresh leaf, clear side view, detailed natural-history illustration, centered on a clean white background, one subject only, no text, no collage."],
  ["Chrysalis", "One green butterfly chrysalis hanging vertically from a thin twig, detailed close-up natural-history illustration, centered on a clean white background, one subject only, no text, no collage."],
  ["Emerging", "One adult butterfly emerging from its green chrysalis, wings partly unfolded and body clearly visible, detailed natural-history illustration, centered on a clean white background, one subject only, no text, no collage."],
  ["Adult butterfly", "One fully formed orange and black monarch butterfly with both wings open, detailed wing patterns, clear side view, natural-history illustration, centered on a clean white background, one subject only, no text, no collage."]
];
(async () => {
  const out = path.join(process.cwd(), "pollinations-seven-panel-artifacts");
  await fs.mkdir(out, { recursive: true });
  const results = [];
  for (let i = 0; i < stages.length; i++) {
    if (i > 0) await sleep(46000);
    const [label, prompt] = stages[i];
    let response, bytes;
    for (let attempt = 1; attempt <= 3; attempt++) {
      const url = new URL("https://image.pollinations.ai/prompt/" + encodeURIComponent(prompt));
      url.searchParams.set("width", "768");
      url.searchParams.set("height", "768");
      url.searchParams.set("seed", String(771900 + i));
      url.searchParams.set("nologo", "true");
      response = await fetch(url.href, { headers: { accept: "image/jpeg,image/png,image/webp" }, signal: AbortSignal.timeout(65000), redirect: "follow" });
      if (response.ok && (response.headers.get("content-type") || "").startsWith("image/")) {
        bytes = Buffer.from(await response.arrayBuffer());
        break;
      }
      if ((response.status === 429 || response.status === 503) && attempt < 3) {
        const retry = Number(response.headers.get("retry-after")) || 46;
        await sleep(Math.max(46000, Math.min(90000, retry * 1000)));
        continue;
      }
      throw new Error("Pollinations stage " + (i + 1) + " HTTP " + response.status);
    }
    assert.ok(bytes && bytes.length > 10000, "Invalid image for stage " + (i + 1));
    const signature = bytes.subarray(0, 12);
    const isJpeg = signature[0] === 255 && signature[1] === 216 && signature[2] === 255;
    const isPng = signature[0] === 137 && signature[1] === 80 && signature[2] === 78 && signature[3] === 71;
    const isWebp = signature.toString("ascii", 8, 12) === "WEBP";
    assert.ok(isJpeg || isPng || isWebp, "Bad image signature for stage " + (i + 1));
    const filename = String(i + 1).padStart(2, "0") + "-" + label.toLowerCase().replace(/\s+/g, "-") + ".png";
    const ext = isJpeg ? "jpg" : isWebp ? "webp" : "png";
    const finalName = filename.replace(/\.png$/, "." + ext);
    await fs.writeFile(path.join(out, finalName), bytes);
    results.push({ number: i + 1, label, prompt, file: finalName, bytes: bytes.length });
    console.log("POLLINATIONS_STAGE_PANEL_OK", JSON.stringify(results.at(-1)));
  }
  await fs.writeFile(path.join(out, "stages.json"), JSON.stringify(results, null, 2));
})().catch(error => { console.error(error); process.exit(1); });
