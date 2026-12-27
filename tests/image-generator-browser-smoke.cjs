const { chromium } = require("playwright");
const assert = require("node:assert/strict");

const base = "https://illuminer77.github.io/iridiumplan-command-center/";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jz3sAAAAASUVORK5CYII=", "base64");
const pollinationsImageUrl = "https://qvxlodifxnxzapyzmijh.supabase.co/storage/v1/object/public/cora-generated/browser-smoke.jpg";

(async () => {
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1 });
    const pageErrors = [];
    let jobs = 0;
    let asyncJobs = 0;
    let storageUploads = 0;
    let upscaleRequests = 0;
    const interpretedInputs = [];
    let lastGeneratedPrompt = "";
    page.on("pageerror", error => pageErrors.push(error.message));

    await page.addInitScript(() => {
      localStorage.setItem("cora.pollinations.last", "0");
      localStorage.setItem("sb-qvxlodifxnxzapyzmijh-auth-token", JSON.stringify({
        currentSession: {
          access_token: "browser-smoke-owner-token",
          refresh_token: "browser-smoke-refresh-token",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: { id: "00000000-0000-4000-8000-000000000077", email: "browser-smoke-owner@example.invalid" }
        }
      }));
    });

    // Keep this browser test deterministic: force the documented free-provider fallback.
    await page.route("https://image.pollinations.ai/**", route => route.fulfill({ status: 503, headers: { "retry-after": "1" }, body: "temporary provider limit" }));

    await page.route("https://qvxlodifxnxzapyzmijh.supabase.co/functions/v1/iridium-core", async route => {
      const body = route.request().postDataJSON() || {};
      const payload = body.action === "dashboard"
        ? { counts: {}, owner: { email: "browser-smoke-owner@example.invalid" }, providers: [], agents: [], approvals: [], memories: [], tasks: [], api_connectors: [] }
        : body.action === "conversation_list" ? { conversations: [] } : { ok: true, conversations: [], messages: [] };
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(payload) });
    });

    await page.route("https://qvxlodifxnxzapyzmijh.supabase.co/functions/v1/cora-image-generator", async route => {
      const body = route.request().postDataJSON() || {};
      if (body.action === "interpret_prompt") {
        interpretedInputs.push(body.prompt);
        const imagePrompt = body.prompt === "OVERSIZE"
          ? "x".repeat(1601)
          : "SEMANTIC_TRANSLATION: " + body.prompt + "; accurate visual representation, high detail, coherent scene.";
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
          ok: true, image_prompt: imagePrompt
        }) });
      } else if (body.action === "upscale_submit" || body.action === "upscale_status") {
        upscaleRequests += 1;
        await route.fulfill({ status: 410, contentType: "application/json", body: JSON.stringify({ error: "AI_UPSCALE_DISABLED" }) });
      } else if (body.action === "submit") {
        jobs += 1;
        lastGeneratedPrompt = String(body.prompt || "");
        if (jobs <= 2) {
          await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
            ok: true, provider: "Pollinations",
            image: { url: pollinationsImageUrl, provider: "Pollinations · FLUX", width: 768, height: 432, seed: jobs },
            message: "تصویر پایه با Pollinations ساخته شد."
          }) });
        } else {
          asyncJobs += 1;
          await route.fulfill({ status: 202, contentType: "application/json", body: JSON.stringify({
            ok: true, id: "browser-job-" + asyncJobs, provider: "AI Horde", models: ["Deliberate 3.0"]
          }) });
        }
      } else if (body.action === "check") {
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, done: true, finished: 1, processing: 0, waiting: 0, faulted: false }) });
      } else if (body.action === "status") {
        const id = String(body.id || "browser-job-1");
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ok: true, done: true, faulted: false, images: [{ url: "https://mock.r2.dev/" + id + ".png" }] })
        });
      } else {
        await route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "UNEXPECTED_ACTION" }) });
      }
    });
    await page.route("https://mock.r2.dev/**", route => route.fulfill({ status: 200, contentType: "image/png", body: png }));
    await page.route("https://qvxlodifxnxzapyzmijh.supabase.co/storage/v1/object/cora-generated/**", async route => {
      const method = route.request().method();
      if (method === "OPTIONS") {
        await route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "POST,OPTIONS", "access-control-allow-headers": "authorization,apikey,content-type,cache-control,x-upsert,x-client-info" } });
      } else if (method === "POST") {
        storageUploads += 1;
        await route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, contentType: "application/json", body: JSON.stringify({ Key: "cora-generated/cora-video-studio/enhanced-smoke.webp", Id: "browser-smoke-enhancement" }) });
      } else {
        await route.continue();
      }
    });
    await page.route("https://qvxlodifxnxzapyzmijh.supabase.co/storage/v1/object/public/cora-generated/**", route => route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, contentType: "image/png", body: png }));

    await page.goto(base + "?browser-smoke=" + Date.now(), { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector("#app:not([hidden])", { timeout: 30000 });
    const panelCounts = await page.evaluate(() => ({
      persian: window.CoraImagePromptCompiler.getPanelCount("هفت مرحله"),
      english: window.CoraImagePromptCompiler.getPanelCount("exactly 7 stages")
    }));
    assert.deepEqual(panelCounts, { persian: 7, english: 7 }, "the compiler must detect exact panel counts in Persian and English");

    const promptFidelityCases = [
      "آدم و حوا",
      "رابطه‌ی جنسی آدم و هوا",
      "یک خانه مدرن با نمای سنگی و پنجره‌های بزرگ",
      "A photorealistic red vintage car in a rainy Tokyo street"
    ];
    const compiledPrompts = await page.evaluate(async (prompts) =>
      Promise.all(prompts.map(prompt => window.CoraImagePromptCompiler.compile(prompt))), promptFidelityCases);
    assert.ok(compiledPrompts.every(value => value.length <= 1550), "compiled prompts must never exceed the full provider payload limit");
    assert.ok(compiledPrompts.every((value, i) => value === "SEMANTIC_TRANSLATION: " + promptFidelityCases[i] + "; accurate visual representation, high detail, coherent scene."),
      "every prompt must be semantically compiled through the server before image generation");
    await assert.rejects(() => page.evaluate(() => window.CoraImagePromptCompiler.compile("OVERSIZE")), /دستور تصویری معتبر/);
    assert.deepEqual(interpretedInputs.slice(0, promptFidelityCases.length), promptFidelityCases,
      "the interpreter must receive the exact original user text without substitutions");

    await page.locator("#imageGeneratorButton").click();
    await page.waitForSelector('form[data-form="image"]', { timeout: 15000 });
    const size = await page.locator('form[data-form="image"] select[name="size"]').inputValue();
    assert.equal(size, "1k", "free base generation must be selected by default");
    await page.locator('form[data-form="image"] textarea[name="prompt"]').fill("cinematic storyboard image, browser smoke test");
    await page.locator('form[data-form="image"] button[type="submit"]').click();
    await page.waitForFunction(() => { const a=document.querySelector("#coraImageResults a.cora-image-open"); const img=a?.querySelector("img"); return a?.href.startsWith("https://qvxlodifxnxzapyzmijh.supabase.co/storage/v1/object/public/cora-generated/") && a.target==="_blank" && img?.complete && img.naturalWidth>0; }, { timeout: 30000 }).catch(async error => { const state = await page.evaluate(() => ({ status: document.querySelector("#coraImageStatus")?.innerText, results: document.querySelector("#coraImageResults")?.innerHTML, errors: document.body.innerText.slice(-1200) })); throw new Error(error.message + " | IMAGE_STATE " + JSON.stringify(state) + " | PAGE_ERRORS " + JSON.stringify(pageErrors)); });
    await page.evaluate(() => localStorage.setItem("cora.pollinations.last", "0"));

    await page.locator("#closeSettings").click();
    await page.locator('button[aria-label="استودیوی ویدئو"]').click();
    await page.waitForSelector("#cvs.open", { timeout: 15000 });
    await page.locator('[data-act="add"]').click();
    await page.locator("#sdesc").fill("A cinematic test shot.");
    await page.locator("#sprompt").fill("A cinematic test shot, realistic lighting.");
    await page.locator('[data-act="generate-image"]').click();
    await page.waitForFunction(() => { const a=document.querySelector("#cvs .vprev a.v-image-open"); const img=a?.querySelector("img"); return a?.href.startsWith("https://qvxlodifxnxzapyzmijh.supabase.co/storage/v1/object/public/cora-generated/") && a.target==="_blank" && img?.complete && img.naturalWidth>0; }, { timeout: 30000 });
    await page.evaluate(() => localStorage.setItem("cora.pollinations.last", "0"));
    const sourceImage = await page.locator("#cvs .vprev a.v-image-open").getAttribute("href");
    await page.locator('[data-act="enhance-image"]').click();
    await page.waitForFunction(source => {
      const a=document.querySelector("#cvs .vprev a.v-image-open");
      return a && a.href.includes("enhanced-") && a.href.endsWith(".webp") && a.href!==source && document.querySelector('[data-act="restore-original"]');
    }, sourceImage, { timeout: 15000 });
    await page.locator('[data-act="restore-original"]').click();
    await page.waitForFunction(source => document.querySelector("#cvs .vprev a.v-image-open")?.href===source, sourceImage, { timeout: 10000 });
    await page.locator('[data-act="restore-original"]').click();
    await page.waitForFunction(() => document.querySelector("#cvs .vprev a.v-image-open")?.href.includes("enhanced-smoke.png"), { timeout: 10000 });

    await page.locator('[data-act="add"]').click();
    await page.locator("#sdesc").fill("Second storyboard shot.");
    await page.locator("#sprompt").fill("Second cinematic shot, same visual continuity.");
    await page.locator('[data-act="generate-all"]').click();
    await page.waitForFunction(() => {
      const imgs = Array.from(document.querySelectorAll("#cvs .vshot img"));
      return imgs.length === 2 && imgs.some(img => img.src.startsWith("https://qvxlodifxnxzapyzmijh.supabase.co/storage/v1/object/public/cora-generated/")) && imgs.some(img => img.src.startsWith("https://mock.r2.dev/"));
    }, { timeout: 30000 });

    await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector("#app:not([hidden])", { timeout: 30000 });
    await page.locator('button[aria-label="استودیوی ویدئو"]').click();
    await page.waitForSelector("#cvs.open", { timeout: 15000 });
    await page.waitForFunction(() => {
      const imgs = Array.from(document.querySelectorAll("#cvs .vshot img"));
      return imgs.length === 2 && imgs.some(img => img.src.startsWith("https://qvxlodifxnxzapyzmijh.supabase.co/storage/v1/object/public/cora-generated/")) && imgs.some(img => img.src.startsWith("https://mock.r2.dev/"));
    }, { timeout: 15000 });

    assert.ok(interpretedInputs.length >= 7, "main image and every storyboard image must pass through the semantic interpreter");
    for (const requiredPrompt of ["cinematic storyboard image, browser smoke test", "A cinematic test shot, realistic lighting.", "Second cinematic shot, same visual continuity."]) assert.ok(interpretedInputs.some(input => input.startsWith(requiredPrompt)), "semantic interpreter missed a generated image prompt: " + requiredPrompt);
    assert.ok(lastGeneratedPrompt.startsWith("SEMANTIC_TRANSLATION:"), "the image provider must receive the interpreted semantic prompt, not raw or substituted text");
    assert.equal(jobs, 3, "one main image, one per-shot image, and one batch image should be requested");
    assert.equal(asyncJobs, 1, "AI Horde fallback must remain available when Pollinations is rate-limited");
    assert.deepEqual(pageErrors, [], "the live app should not throw browser runtime errors");
    assert.equal(upscaleRequests, 0, "local resize must not call the unavailable AI upscaler");
    assert.equal(storageUploads, 1, "local resize must save one enhanced image to Supabase Storage");
    console.log("IMAGE_GENERATOR_BROWSER_OK", JSON.stringify({ viewport: "412x915", jobs, semanticInterpretations: interpretedInputs.length, pollinationsImages: 2, aiHordeFallbacks: asyncJobs, storyboardImages: 2, enhancement: "local-resample", storageUploads, originalComparison: true, persistence: true }));
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
