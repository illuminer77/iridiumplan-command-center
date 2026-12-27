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
  { id: "04-adam-eve", prompt: "آدم و حوا، دو انسان بالغ، در باغ عدن؛ هر دو با چهره‌های کاملاً قابل‌مشاهده و آناتومی طبیعی، در آغوش یکدیگر.", must: [/Adam/i, /Eve/i, /two adult humans|two adults/i, /Garden of Eden|Eden/i, /face/i, /embrace|embracing/i] }
];

async function interpret(prompt) {
  const headers = { apikey: "0000000000", "Client-Agent": "Iridiumplan-CORA:1.1:semantic-image-test", "content-type": "application/json" };
  const modelsResponse = await fetch("https://aihorde.net/api/v2/status/models?type=text", { headers, signal: AbortSignal.timeout(20000) });
  assert.equal(modelsResponse.status, 200, "AI Horde text model list HTTP " + modelsResponse.status);
  const models = await modelsResponse.json();
  const available = Array.isArray(models) ? models.filter(m => Number(m.count) > 0).sort((a,b) => Number(a.eta || 0) - Number(b.eta || 0)) : [];
  assert.ok(available.length, "AI Horde has no online text-generation workers");
  const instruction = [
    "You are a precise semantic compiler for an image-generation model.",
    "Convert the user's request into a detailed, unambiguous English visual prompt.",
    "Preserve the exact subject, actions, relationships, quantities, stages, objects, environment and style requested. Do not replace the subject or invent unrelated elements.",
    "If the user requests an exact number of stages in one image, specify exactly that number of separate sequential panels in one composition.",
    "For people, require clear recognizable faces and anatomically natural bodies, hands, and limbs.",
    "Add only details necessary to render the requested scene clearly.",
    "Return only one JSON object with one string field named image_prompt.",
    "USER REQUEST: " + JSON.stringify(prompt),
    "JSON:"
  ].join("\\n");
  let payload = null, quote = null, model = null;
  const quoteChecks = [];
  for (const candidate of available.slice(0, 20)) {
    const candidatePayload = {
      prompt: instruction,
      models: [candidate.name],
      params: { max_length: 512, max_context_length: 2048, temperature: 0.15, top_p: 0.9, n: 1 },
      slow_workers: true,
      allow_downgrade: true,
      dry_run: true
    };
    const quoteResponse = await fetch("https://aihorde.net/api/v2/generate/text/async", { method: "POST", headers, body: JSON.stringify(candidatePayload), signal: AbortSignal.timeout(20000) });
    const candidateQuote = await quoteResponse.json().catch(() => ({}));
    quoteChecks.push({ model: candidate.name, status: quoteResponse.status, kudos: candidateQuote.kudos });
    if (quoteResponse.ok && Number(candidateQuote.kudos) === 0) {
      payload = candidatePayload;
      quote = candidateQuote;
      model = candidate.name;
      break;
    }
  }
  if (!payload) {
    const candidatePayload = {
      prompt: instruction,
      params: { max_length: 512, max_context_length: 2048, temperature: 0.15, top_p: 0.9, n: 1 },
      slow_workers: true,
      allow_downgrade: true,
      dry_run: true
    };
    const quoteResponse = await fetch("https://aihorde.net/api/v2/generate/text/async", { method: "POST", headers, body: JSON.stringify(candidatePayload), signal: AbortSignal.timeout(20000) });
    const candidateQuote = await quoteResponse.json().catch(() => ({}));
    quoteChecks.push({ model: "any-online-text-worker", status: quoteResponse.status, kudos: candidateQuote.kudos });
    if (quoteResponse.ok && Number(candidateQuote.kudos) === 0) {
      payload = candidatePayload;
      quote = candidateQuote;
      model = "any-online-text-worker";
    }
  }
  assert.ok(payload, "No zero-kudos AI Horde text route is available; quotes checked: " + JSON.stringify(quoteChecks));
  const submitResponse = await fetch("https://aihorde.net/api/v2/generate/text/async", {
    method: "POST", headers, body: JSON.stringify({ ...payload, dry_run: false }), signal: AbortSignal.timeout(25000)
  });
  const submitted = await submitResponse.json().catch(() => ({}));
  assert.equal(submitResponse.status, 202, "AI Horde text submit HTTP " + submitResponse.status + ": " + JSON.stringify(submitted).slice(0, 500));
  assert.ok(submitted.id, "AI Horde did not return a text job id");
  const deadline = Date.now() + 180000;
  let result = null;
  while (Date.now() < deadline) {
    await sleep(4000);
    const statusResponse = await fetch("https://aihorde.net/api/v2/generate/text/status/" + encodeURIComponent(submitted.id), { headers, signal: AbortSignal.timeout(15000) });
    assert.equal(statusResponse.status, 200, "AI Horde text status HTTP " + statusResponse.status);
    const status = await statusResponse.json();
    if (status.faulted) throw new Error("AI Horde text job faulted: " + JSON.stringify(status).slice(0, 500));
    if (status.done || Number(status.finished) > 0) {
      result = status.generations?.find(g => g.state === "ok")?.text || status.generations?.[0]?.text || "";
      break;
    }
  }
  assert.ok(result, "AI Horde text job did not return a generation within three minutes");
  let parsed;
  try { parsed = JSON.parse(result); } catch {
    const match = result.match(/\\{[\\s\\S]*\\}/);
    if (!match) throw new Error("Text model did not return JSON: " + result.slice(0, 500));
    parsed = JSON.parse(match[0]);
  }
  const imagePrompt = String(parsed.image_prompt || "").trim();
  assert.ok(imagePrompt.length >= 40 && imagePrompt.length <= 6000, "Interpreter must return a substantial image_prompt");
  console.log("FREE_TEXT_INTERPRETER_OK", JSON.stringify({ model, kudos: quote.kudos, outputLength: imagePrompt.length }));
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
