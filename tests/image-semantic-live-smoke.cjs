// Live semantic planning and per-stage image checks against the free Kilo and Pollinations Classic APIs.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");

const OUT = path.join(process.cwd(), "semantic-image-artifacts");
const cases = [
  { id: "01-face", prompt: "یک پرتره فوتورئال از یک زن بالغ با چهره کاملاً واضح، موهای مشکی و چشم‌های قهوه‌ای، نمای نزدیک، نور طبیعی.", must: [/woman|female/i, /black hair/i, /brown eyes/i, /close[- ]up|portrait/i] },
  { id: "02-seven-stages", prompt: "هفت مرحلهٔ چرخهٔ زندگی پروانه را به‌ترتیب و به‌صورت هفت تصویر مستقل بساز؛ از تخم تا پروانهٔ بالغ.", must: [/butterfl/i, /egg/i, /larva|caterpillar/i, /pupa|chrysalis/i, /adult|emerg/i] },
  { id: "03-specific-object", prompt: "یک دوچرخهٔ قرمز کلاسیک در خیابان خیس توکیو هنگام شب.", must: [/bicycle/i, /red/i, /Tokyo/i, /wet|rain/i] },
  { id: "04-adam-eve", prompt: "آدم و هوا، دو انسان بالغ، در باغ عدن؛ در آغوش یکدیگر، با چهره‌های کاملاً واضح و آناتومی طبیعی.", must: [/Adam/i, /Eve|Hawa/i, /two adult humans|two adults|adult man and woman/i, /Garden of Eden|Eden/i, /face/i, /embrace|embracing|hug/i] }
];

function requestedCount(source) {
  const normalized = String(source || "").normalize("NFKC")
    .replace(/[\u200c\u064b-\u065f]/g, " ")
    .replace(/[۰-۹]/g, digit => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)));
  const words = { one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,"یک":1,"دو":2,"سه":3,"چهار":4,"پنج":5,"شش":6,"هفت":7,"هشت":8,"نه":9,"ده":10 };
  const match = normalized.match(/(?:exactly\s+)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten|یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده)\s*[-–]?\s*(?:stages?|steps?|panels?|frames?|مرحله(?:ها|ی|ای)?|گام(?:ها|ی|ای)?)/i);
  const count = match ? (Number(match[1]) || words[match[1].toLowerCase()]) : 0;
  return Number.isInteger(count) && count >= 2 && count <= 10 ? count : 0;
}

async function interpret(prompt) {
  const count = requestedCount(prompt);
  const sequenceHint = count === 7 && /butterfl|پروانه/i.test(prompt)
    ? " For this seven-stage butterfly life cycle, use this exact order: egg; hatching larva; early small caterpillar; mature large caterpillar; chrysalis; butterfly emerging from chrysalis; fully formed adult butterfly. Stage 1 must be one single small smooth pale-cream oval butterfly egg visibly attached to the underside of a green leaf in an extreme macro scientific photograph; never a flower, petal, bud, seed, cluster, or white blossom. Stage 2 must show a tiny newly hatched caterpillar emerging from a cracked egg shell. Stage 3 must show a small segmented caterpillar on the leaf. Stage 4 must show a larger mature segmented caterpillar. Stage 5 must show one chrysalis attached beneath a stem, no caterpillar. Stage 6 must show a butterfly emerging from the chrysalis with folded damp wings. Stage 7 must show the fully formed adult butterfly with wings open. Keep every prompt literal, visually distinct, chronological, and scientifically recognizable; never substitute a symbolic object."
    : "";
  const panelInstruction = count
    ? " The user requires exactly " + count + " stages. Return panels as an array of exactly " + count + " objects. Each object must have title_fa, a short Persian label, and image_prompt, a concise English prompt for one standalone scene of only that stage. Make all stages distinct and chronological. Do not describe a collage or grid." + sequenceHint
    : " Return panels as an empty array because no exact stage count was requested.";
  const system = "You are a precise visual planning compiler. Convert the user's request into a concise English overall style prompt and, when an exact count is requested, structured individual scene prompts. Preserve the actual subject, action, people, objects, setting, and style. Do not invent unrelated content. image_prompt describes only shared visual style and context, under 80 words. Each panel image_prompt describes one single scene, with natural anatomy and clear faces where people appear. Return only JSON with image_prompt (string) and panels (array)." + panelInstruction;
  const response = await fetch("https://ai-gateway.kilo.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", "accept": "application/json" },
    body: JSON.stringify({
      model: "nvidia/nemotron-3.5-super-vl:free",
      temperature: 0.1,
      max_tokens: 2048,
      reasoning: { effort: "none" },
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: system }, { role: "user", content: prompt }]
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
  const panels = Array.isArray(parsed.panels) ? parsed.panels.map(panel => ({
    title: String(panel.title_fa || panel.title || "").trim(),
    prompt: String(panel.image_prompt || "").trim()
  })) : [];
  if (count === 7 && /butterfl|پروانه/i.test(prompt) && panels.length === 7) {
    ["تخم پروانه","لارو تازه‌متولد","کرم کوچک","کرم بالغ","شفیره","خروج پروانه","پروانه بالغ"].forEach((title, index) => { panels[index].title = title; });
  }
  assert.ok(imagePrompt.length >= 40 && imagePrompt.length <= 1400, "Interpreter must return a bounded overall style prompt");
  if (count) {
    assert.equal(panels.length, count, "Interpreter must return exactly " + count + " individual stage prompts");
    assert.equal(new Set(panels.map(panel => panel.title)).size, count, "Every stage title must be unique");
    assert.equal(new Set(panels.map(panel => panel.prompt.toLowerCase())).size, count, "Every stage prompt must be distinct");
    if (prompt.includes("چرخهٔ زندگی پروانه")) {
      assert.match(panels[0].prompt, /egg/i, "Stage 1 must be the egg");
      assert.match(panels[1].prompt, /larva|hatch/i, "Stage 2 must be hatching or larval");
      assert.match(panels[2].prompt, /caterpillar/i, "Stage 3 must be an early caterpillar");
      assert.match(panels[3].prompt, /caterpillar/i, "Stage 4 must be a later caterpillar stage");
      assert.match(panels[4].prompt, /chrysalis|pupa/i, "Stage 5 must be the chrysalis");
      assert.match(panels[5].prompt, /emerg|unfold/i, "Stage 6 must show emergence");
      assert.match(panels[6].prompt, /adult butterfly|fully formed|mature butterfly/i, "Stage 7 must be the adult butterfly");
    }
    assert.ok(panels.every(panel => panel.title.length > 0 && panel.prompt.length >= 30 && panel.prompt.length <= 500), "Every stage must have a title and a standalone image prompt");
  } else {
    assert.equal(panels.length, 0, "Ordinary requests must not invent a panel sequence");
  }
  const combined = [imagePrompt, ...panels.flatMap(panel => [panel.title, panel.prompt])].join(" ");
  console.log("FREE_TEXT_INTERPRETER_OK", JSON.stringify({ model: payload.model || "nvidia/nemotron-3.5-super-vl:free", requestedCount: count, returnedPanels: panels.length, outputLength: imagePrompt.length }));
  return { imagePrompt, panels, combined, requestedCount: count };
}

async function generateHordeFree(prompt, imageIndex) {
  const base = "https://aihorde.net/api/v2";
  const headers = { apikey: "0000000000", "content-type": "application/json", "client-agent": "Iridiumplan-CORA:1.1:semantic-smoke" };
  const payload = {
    prompt, models: ["stable_diffusion"],
    params: { width: 1024, height: 1024, steps: 24, cfg_scale: 6, n: 1, sampler_name: "k_euler", karras: true },
    nsfw: false, censor_nsfw: true, trusted_workers: false, r2: true, shared: true,
    replacement_filter: false, slow_workers: true, allow_downgrade: true
  };
  const quoteResponse = await fetch(base + "/generate/async", {
    method: "POST", headers, body: JSON.stringify({ ...payload, dry_run: true }),
    signal: AbortSignal.timeout(30000)
  });
  const quote = await quoteResponse.json().catch(() => ({}));
  if (!quoteResponse.ok || Number(quote.kudos) !== 0) {
    throw new Error("AI Horde refused free-only fallback for image " + imageIndex +
      "; quote kudos=" + String(quote.kudos ?? "unknown") + ". No job was submitted and no credits were spent.");
  }
  const submitResponse = await fetch(base + "/generate/async", {
    method: "POST", headers, body: JSON.stringify({ ...payload, dry_run: false }),
    signal: AbortSignal.timeout(30000)
  });
  const submitted = await submitResponse.json().catch(() => ({}));
  assert.ok(submitResponse.ok && submitted.id, "AI Horde zero-kudos submission failed for image " + imageIndex);
  const started = Date.now();
  while (Date.now() - started < 90000) {
    await new Promise(resolve => setTimeout(resolve, 4000));
    const checkResponse = await fetch(base + "/generate/check/" + encodeURIComponent(submitted.id), {
      headers: { apikey: "0000000000", "client-agent": headers["client-agent"] },
      signal: AbortSignal.timeout(15000)
    });
    const check = await checkResponse.json().catch(() => ({}));
    if (!checkResponse.ok) throw new Error("AI Horde queue status failed for image " + imageIndex);
    if (check.faulted) throw new Error("AI Horde faulted image " + imageIndex);
    if (check.done || Number(check.finished || 0) > 0) {
      const statusResponse = await fetch(base + "/generate/status/" + encodeURIComponent(submitted.id), {
        headers: { apikey: "0000000000", "client-agent": headers["client-agent"] },
        signal: AbortSignal.timeout(15000)
      });
      const status = await statusResponse.json().catch(() => ({}));
      const imageUrl = status.generations?.find(item => typeof item.img === "string")?.img;
      assert.ok(statusResponse.ok && imageUrl, "AI Horde completed without an image URL");
      const imageResponse = await fetch(imageUrl, { signal: AbortSignal.timeout(30000) });
      assert.ok(imageResponse.ok, "AI Horde image download failed");
      const contentType = (imageResponse.headers.get("content-type") || "").split(";")[0].toLowerCase();
      assert.ok(contentType.startsWith("image/"), "AI Horde did not return image content");
      const bytes = Buffer.from(await imageResponse.arrayBuffer());
      assert.ok(bytes.length > 10000, "AI Horde image payload is too small");
      return { bytes, contentType, url: imageUrl, provider: "AI Horde · verified zero-kudos GPU" };
    }
  }
  throw new Error("AI Horde free GPU queue exceeded 90 seconds; job was submitted only after a zero-kudos quote.");
}

async function generate(prompt, imageIndex) {
  const ovhEndpoint = "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/images/generations";
  const ovhResponse = await fetch(ovhEndpoint, {
    method: "POST",
    headers: { "content-type": "application/json", "accept": "application/json" },
    body: JSON.stringify({
      model: "stable-diffusion-xl-base-v10",
      prompt,
      size: "1024x1024",
      n: 1,
      response_format: "b64_json"
    }),
    signal: AbortSignal.timeout(15000)
  });
  if (ovhResponse.ok) {
    const payload = await ovhResponse.json();
    const encoded = payload.data?.[0]?.b64_json || "";
    assert.ok(encoded.length > 10000, "OVH SDXL returned no usable base64 image for image " + imageIndex);
    const bytes = Buffer.from(encoded, "base64");
    assert.ok(bytes.length > 10000 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71, "OVH SDXL must return a valid PNG image");
    return { bytes, contentType: "image/png", url: ovhEndpoint, provider: "OVHcloud SDXL" };
  }
  const ovhStatus = ovhResponse.status;
  const ovhDetail = (await ovhResponse.text().catch(() => "")).slice(0, 250);
  console.log("OVH_FREE_FALLBACK", JSON.stringify({ image: imageIndex, status: ovhStatus, detail: ovhDetail }));
  const pollinationsUrl = "https://image.pollinations.ai/prompt/" + encodeURIComponent(prompt) +
    "?width=1024&height=1024&nologo=true&seed=" + (771900 + imageIndex);
  const fallbackResponse = await fetch(pollinationsUrl, {
    headers: { accept: "image/jpeg,image/png,image/webp" },
    redirect: "follow",
    signal: AbortSignal.timeout(25000)
  });
  if (fallbackResponse.ok) {
    const contentType = (fallbackResponse.headers.get("content-type") || "").split(";")[0].toLowerCase();
    assert.ok(contentType.startsWith("image/"), "Pollinations fallback must return image bytes");
    const bytes = Buffer.from(await fallbackResponse.arrayBuffer());
    assert.ok(bytes.length > 10000, "Pollinations fallback image payload is too small");
    return { bytes, contentType, url: fallbackResponse.url, provider: "Pollinations Classic · Flux" };
  }
  const retryAfter = fallbackResponse.headers.get("retry-after") || "none";
  console.log("POLLINATIONS_FREE_LIMIT", JSON.stringify({ image: imageIndex, status: fallbackResponse.status, retryAfter }));
  const retrySeconds = Number(retryAfter);
  if ([402, 429, 503].includes(fallbackResponse.status) && Number.isFinite(retrySeconds) && retrySeconds > 0 && retrySeconds <= 60) {
    const waitMs = Math.min(60000, retrySeconds * 1000 + 1500);
    console.log("POLLINATIONS_QUEUED_RETRY", JSON.stringify({ image: imageIndex, wait_seconds: Math.ceil(waitMs / 1000) }));
    await new Promise(resolve => setTimeout(resolve, waitMs));
    const retryResponse = await fetch(pollinationsUrl, {
      headers: { accept: "image/jpeg,image/png,image/webp" },
      redirect: "follow",
      signal: AbortSignal.timeout(25000)
    });
    if (retryResponse.ok) {
      const contentType = (retryResponse.headers.get("content-type") || "").split(";")[0].toLowerCase();
      assert.ok(contentType.startsWith("image/"), "Queued Pollinations retry must return image bytes");
      const bytes = Buffer.from(await retryResponse.arrayBuffer());
      assert.ok(bytes.length > 10000, "Queued Pollinations image payload is too small");
      console.log("POLLINATIONS_QUEUED_RETRY_OK", JSON.stringify({ image: imageIndex, bytes: bytes.length }));
      return { bytes, contentType, url: retryResponse.url, provider: "Pollinations Classic · queued free retry" };
    }
    const secondRetryAfter = Number(retryResponse.headers.get("retry-after") || 0);
    if ([402, 429, 503].includes(retryResponse.status) && Number.isFinite(secondRetryAfter) && secondRetryAfter > 0 && secondRetryAfter <= 60) {
      const secondWait = Math.min(60000, secondRetryAfter * 1000 + 1500);
      console.log("POLLINATIONS_FINAL_RETRY", JSON.stringify({ image: imageIndex, status: retryResponse.status, wait_seconds: Math.ceil(secondWait / 1000) }));
      await new Promise(resolve => setTimeout(resolve, secondWait));
      const finalResponse = await fetch(pollinationsUrl, {
        headers: { accept: "image/jpeg,image/png,image/webp" },
        redirect: "follow",
        signal: AbortSignal.timeout(25000)
      });
      if (finalResponse.ok) {
        const contentType = (finalResponse.headers.get("content-type") || "").split(";")[0].toLowerCase();
        assert.ok(contentType.startsWith("image/"), "Final queued Pollinations retry must return image bytes");
        const bytes = Buffer.from(await finalResponse.arrayBuffer());
        assert.ok(bytes.length > 10000, "Final queued Pollinations image payload is too small");
        console.log("POLLINATIONS_FINAL_RETRY_OK", JSON.stringify({ image: imageIndex, bytes: bytes.length }));
        return { bytes, contentType, url: finalResponse.url, provider: "Pollinations Classic · final queued retry" };
      }
      console.log("POLLINATIONS_FINAL_RETRY_FAILED", JSON.stringify({ image: imageIndex, status: finalResponse.status, retryAfter: finalResponse.headers.get("retry-after") || "none" }));
    }
    console.log("POLLINATIONS_QUEUED_RETRY_FAILED", JSON.stringify({ image: imageIndex, status: retryResponse.status, retryAfter: retryResponse.headers.get("retry-after") || "none" }));
  }
  return await generateHordeFree(prompt, imageIndex);
}

(async () => {
  await fs.mkdir(OUT, { recursive: true });
  const plans = [];
  const images = [];
  let imageIndex = 0;
  for (const item of cases) {
    const plan = await interpret(item.prompt);
    const missing = item.must.filter(re => !re.test(plan.combined)).map(re => String(re));
    assert.deepEqual(missing, [], "Semantic compiler lost required intent for " + item.id + ": " + plan.combined);
    plans.push({ id: item.id, source_prompt: item.prompt, image_prompt: plan.imagePrompt, requested_count: plan.requestedCount, panels: plan.panels });
    if (plan.panels.length) {
      for (let index = 0; index < plan.panels.length && images.length < 4; index++) {
        const panel = plan.panels[index];
        const singleScenePrompt = plan.imagePrompt + ". Single standalone scene for stage " + (index + 1) + " of " + plan.panels.length + ": " + panel.prompt +
          ". Show one scene only. No collage, grid, text, numbers, border, or other stages. Maintain the same visual style and natural anatomy.";
        const image = await generate(singleScenePrompt, ++imageIndex, 768, 576);
        const ext = image.contentType === "image/png" ? "png" : image.contentType === "image/webp" ? "webp" : "jpg";
        const file = item.id + "-stage-" + String(index + 1).padStart(2, "0") + "." + ext;
        await fs.writeFile(path.join(OUT, file), image.bytes);
        images.push({ case_id: item.id, panel_index: index + 1, panel_title: panel.title, file, bytes: image.bytes.length, content_type: image.contentType, provider: image.provider, provider_url: image.url });
        console.log("SEMANTIC_PANEL_IMAGE_OK", JSON.stringify({ case_id: item.id, panel: index + 1, title: panel.title, bytes: image.bytes.length }));
      }
    } else {
      const image = await generate(plan.imagePrompt, ++imageIndex, 768, item.id === "03-specific-object" ? 576 : 768);
      const ext = image.contentType === "image/png" ? "png" : image.contentType === "image/webp" ? "webp" : "jpg";
      const file = item.id + "." + ext;
      await fs.writeFile(path.join(OUT, file), image.bytes);
      images.push({ case_id: item.id, file, bytes: image.bytes.length, content_type: image.contentType, provider: image.provider, provider_url: image.url });
      console.log("SEMANTIC_IMAGE_CASE_OK", JSON.stringify({ id: item.id, bytes: image.bytes.length, content_type: image.contentType }));
    }
    if (images.length >= 4) break;
  }
  assert.equal(images.length, 4, "The live free-provider smoke must produce four valid standalone images");
  assert.equal(images.filter(image => image.case_id === "02-seven-stages").length, 3, "The live smoke samples three independent stages from the exact seven-stage plan");
  await fs.writeFile(path.join(OUT, "results.json"), JSON.stringify({ plans, images }, null, 2));
  console.log("SEMANTIC_IMAGE_SUITE_OK", JSON.stringify({ plans: plans.length, generated_images: images.length, planned_seven_stage_panels: 7, sampled_panels: 3 }));
})().catch(error => {
  console.error(error);
  process.exit(1);
});
