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
  { id: "04-adam-eve", prompt: "آدم و هوا، دو انسان بالغ، در باغ عدن؛ در آغوش یکدیگر، با چهره‌های کاملاً واضح و آناتومی طبیعی.", must: [/Adam/i, /Eve|Hawa/i, /two adult humans|two adults|adult man and woman/i, /Garden of Eden|Eden/i, /face/i, /embrace|embracing|hug/i] }
];

async function interpret(prompt) {
  const response = await fetch("https://api.kilo.ai/api/gateway/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", "accept": "application/json" },
    body: JSON.stringify({
      model: "nvidia/nemotron-3.5-super-vl:free",
      temperature: 0.1,
      max_tokens: 2048,
      reasoning: { effort: "none" },
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: "You are a precise image-intent compiler. Convert the user's request into a concise, detailed English image-generation prompt. Preserve the actual requested subject, action, people, count, objects, setting, and style. Do not change the subject or invent unrelated elements. For a requested exact number of stages, describe exactly that many distinct panels and explicitly prohibit extra panels. For people, specify clearly visible recognizable faces and natural human anatomy. Keep image_prompt under 100 words. Use short phrases, not long explanations. Return only one JSON object with one string field named image_prompt." },
        { role: "user", content: prompt }
      ]
    }),
    signal: AbortSignal.timeout(30000)
  });
  const raw = await response.text();
  assert.equal(response.status, 200, "Kilo anonymous free text interpreter HTTP " + response.status + ": " + raw.slice(0, 500));
  const payload = JSON.parse(raw);
  const content = String(payload.choices?.[0]?.message?.content || "").trim();
  let parsed;
  try { parsed = JSON.parse(content); } catch {
    const first = content.indexOf("{"), last = content.lastIndexOf("}");
    if (first < 0 || last <= first) throw new Error("Kilo text model did not return JSON: " + raw.slice(0, 700));
    parsed = JSON.parse(content.slice(first, last + 1));
  }
  const imagePrompt = String(parsed.image_prompt || "").trim();
  assert.ok(imagePrompt.length >= 40 && imagePrompt.length <= 6000, "Interpreter must return a substantial image_prompt");
  console.log("FREE_TEXT_INTERPRETER_OK", JSON.stringify({ model: payload.model || "nvidia/nemotron-3.5-super-vl:free", outputLength: imagePrompt.length }));
  return imagePrompt;
}

function enforcePanelLayout(source, prompt) {
  const clean = String(source || "").normalize("NFKC").replace(/[\u200c\u064b-\u065f]/g, " ").replace(/[۰-۹]/g, d => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
  const words = { one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10, "یک":1, "دو":2, "سه":3, "چهار":4, "پنج":5, "شش":6, "هفت":7, "هشت":8, "نه":9, "ده":10 };
  const match = clean.match(/(?:exactly\s+)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten|یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده)\s*[-–]?\s*(?:stages?|steps?|panels?|frames?|مرحله(?:ها|ی|ای)?|گام(?:ها|ی|ای)?)/i);
  if (!match) return prompt;
  const count = Number(match[1]) || words[match[1].toLowerCase()];
  if (!Number.isInteger(count) || count < 2 || count > 10) return prompt;
  if (count === 7) {
    return prompt + " FINAL COMPOSITION CONSTRAINT: show exactly seven and only seven distinct numbered panels in a single landscape infographic, arranged as four panels across the top row and three panels across the bottom row. No 3-by-3 grid, no eighth or ninth panel, no blank cells, no duplicate stages. Each panel must contain one complete, clearly recognizable, different stage in the correct sequence, with a large visible number from 1 to 7.";
  }
  const columns = count <= 8 ? Math.ceil(count / 2) : 3;
  return prompt + " FINAL COMPOSITION CONSTRAINT: show exactly " + count + " and only " + count + " distinct numbered panels in one image, arranged in " + columns + " columns. No extra, blank, or duplicate panels. Each panel contains one complete, clearly recognizable, different stage in correct sequence.";
}

async function generate(prompt, index) {
  const width = index === 2 ? 768 : 768;
  const height = index === 2 ? 576 : 768;
  const url = "https://image.pollinations.ai/prompt/" + encodeURIComponent(prompt) +
    "?width=" + width + "&height=" + height + "&seed=" + (771900 + index) + "";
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
    if (i > 0) await sleep(46000);
    const imagePrompt = enforcePanelLayout(item.prompt, await interpret(item.prompt));
    const missing = item.must.filter(re => !re.test(imagePrompt)).map(re => String(re));
    assert.deepEqual(missing, [], "Semantic compiler lost required intent for " + item.id + ": " + imagePrompt);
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
