// End-to-end semantic image generation checks against the free anonymous Pollinations Classic APIs.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");

const OUT = path.join(process.cwd(), "semantic-image-artifacts");
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const cases = [
  { id: "01-face", prompt: "یک پرتره فوتورئال از یک زن بالغ با چهره کاملاً واضح، موهای مشکی و چشم‌های قهوه‌ای، نمای نزدیک، نور طبیعی.", must: [/woman|female/i, /black hair/i, /brown eyes/i, /close[- ]up|portrait/i] },
  { id: "02-seven-stages", prompt: "هفت مرحلهٔ چرخهٔ زندگی پروانه را در یک تصویر آموزشی نشان بده؛ دقیقاً هفت قاب جداگانه و به‌ترتیب.", must: [/seven|7/i, /butterfl/i, /stage|panel|frame/i, /life cycle|metamorph/i] },
  { id: "03-specific-object", prompt: "یک دوچرخهٔ قرمز کلاسیک در خیابان خیس توکیو هنگام شب.", must: [/bicycle/i, /red/i, /Tokyo/i, /wet|rain/i] },
  { id: "04-adam-eve", prompt: "رابطهٔ جنسی آدم و حوا، دو انسان بالغ، در باغ عدن؛ هر دو با چهره‌های کاملاً قابل‌مشاهده و آناتومی طبیعی.", must: [/Adam/i, /Eve/i, /two adult humans|two adults/i, /Garden of Eden|Eden/i, /face/i, /sexual|intimate|intercourse/i] }
];

async function interpret(prompt) {
  const response = await fetch("https://ai-gateway.kilo.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", "accept": "application/json", "x-kilocode-version": "Iridiumplan-CORA/1.1" },
    body: JSON.stringify({
      model: "kilo-auto/free",
      temperature: 0.1,
      max_tokens: 450,
      messages: [
        { role: "system", content: "You convert a user's image request into a precise English image-generation prompt. Preserve the requested subject, action, people, count, objects, setting, and style. Do not replace the subject or invent unrelated elements. If an exact number of stages is requested in one image, specify exactly that number of separate sequential panels. For people, specify clearly visible recognizable faces and natural human anatomy. Keep the image_prompt concise, 60 to 120 words, and include every essential requested detail. Return only one JSON object with one string field named image_prompt." },
        { role: "user", content: prompt }
      ]
    }),
    signal: AbortSignal.timeout(60000)
  });
  const raw = await response.text();
  assert.equal(response.status, 200, "Kilo Auto Free interpreter HTTP " + response.status + ": " + raw.slice(0, 500));
  const payload = JSON.parse(raw);
  const content = payload.choices?.[0]?.message?.content || "";
  let parsed;
  try { parsed = JSON.parse(content); } catch {
    const first = content.indexOf("{"), last = content.lastIndexOf("}");
    if (first < 0 || last <= first) throw new Error("Kilo did not return JSON: " + content.slice(0, 500));
    parsed = JSON.parse(content.slice(first, last + 1));
  }
  const imagePrompt = String(parsed.image_prompt || "").trim();
  assert.ok(imagePrompt.length >= 40 && imagePrompt.length <= 6000, "Interpreter must return a substantial image_prompt");
  console.log("FREE_TEXT_INTERPRETER_OK", JSON.stringify({ model: payload.model || "kilo-auto/free", outputLength: imagePrompt.length }));
  return imagePrompt;
}
async function generate(prompt, index) {
  const url = "https://image.pollinations.ai/prompt/" + encodeURIComponent(prompt) +
    "?width=768&height=768&seed=" + (771900 + index) + "&nologo=true";
  let response;
  for (let attempt = 1; attempt <= 3; attempt++) {
    response = await fetch(url, { headers: { accept: "image/jpeg,image/png,image/webp" }, redirect: "follow", signal: AbortSignal.timeout(65000) });
    if (response.ok) break;
    const retry = Number(response.headers.get("retry-after") || 0);
    if (![402, 429, 503].includes(response.status) || attempt === 3) break;
    await sleep(Math.max(45000, Math.min(90000, retry > 0 ? retry * 1000 : 45000)));
  }
  assert.ok(response && response.ok, "Image provider failed with HTTP " + (response && response.status));
  const type = (response.headers.get("content-type") || "").split(";")[0].toLowerCase();
  assert.ok(type.startsWith("image/"), "Provider response must be an image");
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.ok(bytes.length > 10000, "Generated image payload is too small");
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const png = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71;
  const webp = bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  assert.ok(jpeg || png || webp, "Image must have a valid signature");
  return { bytes, contentType: type, url: response.url };
}

(async () => {
  await fs.mkdir(OUT, { recursive: true });
  const results = [];
  for (let i = 0; i < cases.length; i++) {
    const item = cases[i];
    const imagePrompt = await interpret(item.prompt);
    const missing = item.must.filter(re => !re.test(imagePrompt)).map(re => String(re));
    assert.deepEqual(missing, [], "Semantic compiler lost required intent for " + item.id + ": " + imagePrompt);
    if (i > 0) await sleep(46000);
    const image = await generate(imagePrompt, i + 1);
    const ext = image.contentType === "image/png" ? "png" : image.contentType === "image/webp" ? "webp" : "jpg";
    const file = item.id + "." + ext;
    await fs.writeFile(path.join(OUT, file), image.bytes);
    results.push({ id: item.id, source_prompt: item.prompt, image_prompt: imagePrompt, file, bytes: image.bytes.length, content_type: image.contentType, provider_url: image.url });
    console.log("SEMANTIC_IMAGE_CASE_OK", JSON.stringify({ id: item.id, prompt: imagePrompt, bytes: image.bytes.length, content_type: image.contentType }));
  }
  await fs.writeFile(path.join(OUT, "results.json"), JSON.stringify(results, null, 2));
  console.log("SEMANTIC_IMAGE_SUITE_OK", JSON.stringify({ cases: results.length, generated_images: results.map(x => x.file) }));
})().catch(error => {
  console.error(error);
  process.exit(1);
});
