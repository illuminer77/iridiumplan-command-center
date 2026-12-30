const { chromium } = require("playwright");
const assert = require("node:assert/strict");

const base = "https://illuminer77.github.io/iridiumplan-command-center/";
const png = Buffer.from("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", "base64");

(async () => {
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--enable-webgl", "--ignore-gpu-blocklist", "--use-gl=angle", "--use-angle=swiftshader"] });
  try {
    const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1 });
    const pageErrors = [];
    const providerFrameErrors = [];
    const externalFrameResults = [];
    let activeProviderName = "none";
    let pollinationsRequests = 0;
    let ovhRequests = 0;
    let aiHordeSubmissions = 0;
    let asyncJobs = 0;
    let storageUploads = 0;
    let upscaleRequests = 0;
    const interpretedInputs = [];
    let lastGeneratedPrompt = "";
    page.on("pageerror", error => {
      if (activeProviderName !== "none") providerFrameErrors.push({ service: activeProviderName, message: error.message });
      else if (/Failed to read the 'localStorage' property from 'Window': Access is denied for this document/.test(error.message)) providerFrameErrors.push({ service: "embedded-provider", message: error.message });
      else pageErrors.push(error.message);
    });
    const inspectEmbeddedFrame = async service => {
      let frame = null;
      for (let attempt = 0; attempt < 14; attempt += 1) {
        frame = page.frames().filter(candidate => candidate !== page.mainFrame()).slice(-1)[0] || null;
        if (frame && frame.url() !== "about:blank") break;
        await page.waitForTimeout(500);
      }
      if (!frame) {
        externalFrameResults.push({ service, status: "frame-missing" });
        return;
      }
      await frame.waitForURL(/^(https:\/\/|chrome-error:\/\/)/, { timeout: 7000 }).catch(() => {});
      await frame.waitForLoadState("domcontentloaded", { timeout: 7000 }).catch(() => {});
      const frameUrl = frame.url();
      const details = await frame.evaluate(() => ({
        title: document.title || "",
        text: (document.body?.innerText || "").slice(0, 180)
      })).catch(error => ({ error: error.message }));
      const body = details.text || "";
      const blocked = frameUrl.startsWith("chrome-error:") || /refused to connect|refused to display|blocked by.*frame|cannot be displayed in a frame/i.test(body);
      externalFrameResults.push({
        service,
        status: blocked ? "frame-blocked" : details.error ? "unreadable" : body.trim() ? "rendered" : "empty",
        url: frameUrl,
        title: details.title || "",
        sample: body || details.error || ""
      });
    };

    await page.addInitScript(() => {
      localStorage.setItem("cora.pollinations.last", "0"); localStorage.setItem("cora.ovh.sdxl.last", "0"); localStorage.removeItem("cora.pollinations.blockedUntil"); localStorage.removeItem("cora.ovh.sdxl.blockedUntil"); localStorage.setItem("cora.ovh.sdxl.last", "0");
      localStorage.setItem("sb-qvxlodifxnxzapyzmijh-auth-token", JSON.stringify({
        currentSession: {
          access_token: "browser-smoke-owner-token",
          refresh_token: "browser-smoke-refresh-token",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: { id: "00000000-0000-4000-8000-000000000077", email: "browser-smoke-owner@example.invalid" }
        }
      }));
    });

    // OVH serves the main and first storyboard images; a simulated OVH outage and Pollinations FREE_LIMIT must never create a paid job.
    await page.route("https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/images/generations", async route => {
      const request = route.request();
      const corsHeaders = {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers": "content-type"
      };
      if (request.method() === "OPTIONS") {
        await route.fulfill({ status: 204, headers: corsHeaders, body: "" });
        return;
      }
      ovhRequests += 1;
      const body = request.postDataJSON() || {};
      assert.equal(body.model, "stable-diffusion-xl-base-v10");
      assert.equal(body.size, "1024x1024");
      if (ovhRequests <= 2) {
        await route.fulfill({
          status: 200,
          headers: corsHeaders,
          contentType: "application/json",
          body: JSON.stringify({ model: body.model, data: [{ b64_json: png.toString("base64") }] })
        });
      } else {
        await route.fulfill({
          status: 503,
          headers: corsHeaders,
          contentType: "application/json",
          body: JSON.stringify({ error: "temporary OVH outage" })
        });
      }
    });

    await page.route("https://image.pollinations.ai/**", async route => {
      pollinationsRequests += 1;
      await route.fulfill({ status: 402, headers: { "retry-after": "1", "access-control-allow-origin": "*" }, contentType: "application/json", body: JSON.stringify({ code: "FREE_LIMIT" }) });
    });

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
        const source = String(body.prompt || "");
        const isSevenStage = /(?:هفت|seven|7)\s*(?:مرحله|stages?)/i.test(source);
        const panels = isSevenStage ? [
          ["تخم", "A single butterfly egg attached to a green leaf, close-up natural history scene."],
          ["لارو", "A tiny butterfly larva hatching from its egg on a leaf, one clear subject."],
          ["کرم", "A young caterpillar feeding on a fresh green leaf, macro natural history scene."],
          ["رشد", "A larger mature caterpillar resting on a leaf after growing, one clear subject."],
          ["شفیره", "A butterfly chrysalis hanging from a twig, close-up natural history scene."],
          ["خروج", "An adult butterfly emerging from its chrysalis, wings unfolding, one clear subject."],
          ["پروانه بالغ", "A fully formed adult butterfly resting on a flower with open colorful wings."]
        ].map(([title, image_prompt]) => ({ title, image_prompt })) : [];
        const imagePrompt = body.prompt === "OVERSIZE"
          ? "x".repeat(1601)
          : "SEMANTIC_TRANSLATION: " + source + "; accurate visual representation, high detail, coherent scene.";
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
          ok: true, image_prompt: imagePrompt, panels, requested_count: isSevenStage ? 7 : 0
        }) });
      } else if (body.action === "upscale_submit" || body.action === "upscale_status") {
        upscaleRequests += 1;
        await route.fulfill({ status: 410, contentType: "application/json", body: JSON.stringify({ error: "AI_UPSCALE_DISABLED" }) });
      } else if (body.action === "submit") {
        aiHordeSubmissions += 1;
        lastGeneratedPrompt = String(body.prompt || "");
        await route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({
          error: "FREE_QUOTE_NONZERO",
          kudos_quote: 8,
          message: "AI Horde هزینه ۸ اعتبار اعلام کرد؛ برای جلوگیری از مصرف اعتبار، درخواست ارسال نشد."
        }) });
      } else if (body.action === "check" || body.action === "status") {
        asyncJobs += 1;
        await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "A paid or queued AI Horde job must never be created in this smoke test." }) });
      } else {
        await route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "UNEXPECTED_ACTION" }) });
      }
    });
    await page.route("https://qvxlodifxnxzapyzmijh.supabase.co/storage/v1/object/cora-generated/**", async route => {
      const method = route.request().method();
      if (method === "OPTIONS") {
        await route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "POST,OPTIONS", "access-control-allow-headers": "authorization,apikey,content-type,cache-control,x-upsert,x-client-info" } });
      } else if (method === "POST" || method === "PUT") {
        storageUploads += 1;
        const objectPath = new URL(route.request().url()).pathname.split("/storage/v1/object/")[1];
        await route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, contentType: "application/json", body: JSON.stringify({ Key: objectPath, Id: "browser-smoke-upload-" + storageUploads }) });
      } else {
        await route.continue();
      }
    });
    await page.route("https://qvxlodifxnxzapyzmijh.supabase.co/storage/v1/object/public/cora-generated/**", route => route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, contentType: "image/png", body: png }));

    await page.goto(base + "?browser-smoke=" + Date.now(), { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector("#app:not([hidden])", { timeout: 30000 });
    await page.waitForFunction(() => {
      const canvas = document.getElementById("entityCgi");
      const info = window.CoraFace && typeof window.CoraFace.getDebugInfo === "function" ? window.CoraFace.getDebugInfo() : null;
      return !!(canvas && canvas.dataset.ready === "1" && info && info.ready === true);
    }, null, { timeout: 90000 });
    const faceInfo = await page.evaluate(() => window.CoraFace.getDebugInfo());
    assert.equal(faceInfo.renderer, "threejs-reference-female-particles", "CORA must render the actual 3D face as a particle field");
    assert.ok(faceInfo.particleCount > 1000, "CORA face particle field must contain real geometry");
    assert.ok(faceInfo.morphNames.length >= 30, "CORA face must load the facial morph targets for expression and speech");
    assert.ok(faceInfo.hairMotionEnabled, "CORA hair motion rig must be active");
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
    await assert.rejects(() => page.evaluate(() => window.CoraImagePromptCompiler.compile("OVERSIZE")), /طرح تصویری معتبر/);
    assert.deepEqual(interpretedInputs.slice(0, promptFidelityCases.length), promptFidelityCases,
      "the interpreter must receive the exact original user text without substitutions");
    const sevenPanelPlan = await page.evaluate(() => window.CoraImagePromptCompiler.compilePlan("هفت مرحله از چرخه زندگی پروانه از تخم تا پروانه بالغ"));
    assert.equal(sevenPanelPlan.requestedCount, 7);
    assert.equal(sevenPanelPlan.panels.length, 7);
    assert.equal(new Set(sevenPanelPlan.panels.map(panel => panel.title)).size, 7);
    assert.ok(sevenPanelPlan.panels.every(panel => panel.image_prompt.length >= 30));

    const compositeCheck = await page.evaluate(async () => {
      const colors = ["#ff0000", "#00ff00", "#0000ff", "#ffff00", "#ff00ff", "#00ffff", "#ffffff"];
      const blobs = await Promise.all(colors.map(color => {
        const canvas = document.createElement("canvas");
        canvas.width = 16; canvas.height = 16;
        const context = canvas.getContext("2d");
        context.fillStyle = color; context.fillRect(0, 0, 16, 16);
        return new Promise(resolve => canvas.toBlob(resolve, "image/png"));
      }));
      const panels = colors.map((_, index) => ({ title: "مرحله " + (index + 1) }));
      const composite = await window.CoraImageEngine.composePanels(blobs, panels);
      const bitmap = await createImageBitmap(composite.blob);
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width; canvas.height = bitmap.height;
      const context = canvas.getContext("2d");
      context.drawImage(bitmap, 0, 0);
      const points = [[192,192],[576,192],[960,192],[1344,192],[384,620],[768,620],[1152,620]];
      const samples = points.map(([x,y]) => Array.from(context.getImageData(x,y,1,1).data).slice(0,3).join(","));
      const leftMargin = Array.from(context.getImageData(96,620,1,1).data).slice(0,3);
      const rightMargin = Array.from(context.getImageData(1440,620,1,1).data).slice(0,3);
      bitmap.close();
      return { width: composite.width, height: composite.height, bytes: composite.blob.size, samples, leftMargin, rightMargin };
    });
    assert.equal(compositeCheck.width, 1536);
    assert.equal(compositeCheck.height, 856);
    assert.ok(compositeCheck.bytes > 1000);
    assert.equal(new Set(compositeCheck.samples).size, 7, "Seven distinct panel images must occupy seven deterministic cells");
    assert.ok(compositeCheck.leftMargin[0] < 40 && compositeCheck.rightMargin[0] < 40, "The three-panel bottom row must be centered without phantom panels");

    await page.locator("#imageGeneratorButton").click();
    await page.waitForSelector('form[data-form="image"]', { timeout: 15000 });
    await page.locator("details.cora-image-advanced summary").click();

    // Exercise embedded service launch and real clipboard-to-IndexedDB gallery import on mobile Chromium.
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.evaluate(async base64 => {
      const blob = await (await fetch("data:image/png;base64," + base64)).blob();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    }, png.toString("base64"));
    const generatorButtons = page.locator("#controlContent button[data-generator-url]");
    assert.equal(await generatorButtons.count(), 12, "all twelve generator choices must be in-app buttons");
    activeProviderName = await generatorButtons.first().getAttribute("data-generator-name");
    await generatorButtons.first().click();
    await page.waitForSelector(".cora-generator-overlay iframe.cora-generator-frame", { timeout: 10000 });
    await inspectEmbeddedFrame(activeProviderName);
    await page.waitForTimeout(1200);
    assert.equal(await page.locator(".cora-generator-frame").getAttribute("src"), "https://freeimggen.com/");
    const sandboxTokens = await page.locator(".cora-generator-frame").getAttribute("sandbox");
    assert.ok(!sandboxTokens.includes("allow-popups"), "embedded services must not be able to spawn external tabs or windows");
    await page.locator(".cora-generator-actions button").filter({ hasText: "چسباندن تصویر" }).click();
    await page.locator("#controlContent img[data-cora-image-id]").scrollIntoViewIfNeeded();
    await page.waitForFunction(() => {
      const image = document.querySelector("#controlContent img[data-cora-image-id]");
      const link = image?.closest("a.cora-image-open");
      return image?.complete && image.naturalWidth > 0 && link?.href.startsWith("blob:");
    }, { timeout: 15000 });
    const importedImage = await page.evaluate(() => ({
      image: document.querySelector("#controlContent img[data-cora-image-id]")?.src,
      linkTarget: document.querySelector("#controlContent a.cora-image-open")?.target || "",
      history: JSON.parse(localStorage.getItem("cora.image.history") || "[]")[0]
    }));
    assert.ok(importedImage.image.startsWith("blob:"), "clipboard image must be read back from IndexedDB and displayed in the app gallery");
    assert.equal(importedImage.linkTarget, "", "image preview must not open a new browser tab");
    assert.ok(importedImage.history.idbKey, "imported image metadata must persist in the app gallery");
    await page.locator(".cora-generator-actions button").filter({ hasText: "بستن" }).click();
    const advancedPanel = page.locator("#controlContent details.cora-image-advanced");
    if (!(await advancedPanel.evaluate(element => element.open))) await advancedPanel.locator("summary").click();
    for (let i = 1; i < 12; i += 1) {
      const card = page.locator("#controlContent button[data-generator-url]").nth(i);
      const expectedUrl = new URL(await card.getAttribute("data-generator-url")).href;
      activeProviderName = await card.getAttribute("data-generator-name");
      await card.click();
      await page.waitForFunction(expected => document.querySelector(".cora-generator-frame")?.src === expected,
        expectedUrl, { timeout: 10000 });
      await inspectEmbeddedFrame(activeProviderName);
      await page.waitForTimeout(1200);
      await page.locator(".cora-generator-actions button").filter({ hasText: "بستن" }).click();
      activeProviderName = "none";
    }
    for (const alternate of [
      { name: "Genspark Image Agent", url: "https://www.genspark.ai/" },
      { name: "NightCafe", url: "https://nightcafe.studio/" },
      { name: "Craiyon", url: "https://www.craiyon.com/" }
    ]) {
      const card = page.locator("#controlContent button[data-generator-url]").filter({ hasText: alternate.name });
      activeProviderName = alternate.name + " homepage";
      await card.click();
      await page.locator(".cora-generator-frame").evaluate((frame, url) => { frame.src = url; }, alternate.url);
      await inspectEmbeddedFrame(activeProviderName);
      await page.waitForTimeout(1200);
      await page.locator(".cora-generator-actions button").filter({ hasText: "بستن" }).click();
      activeProviderName = "none";
    }
    console.log("EMBEDDED_PROVIDER_FRAME_RESULTS", JSON.stringify(externalFrameResults));
    console.log("EMBEDDED_PROVIDER_FRAME_ERRORS", JSON.stringify(providerFrameErrors));
    const size = await page.locator('form[data-form="image"] select[name="size"]').inputValue();
    assert.equal(size, "1k", "free base generation must be selected by default");
    await page.locator('form[data-form="image"] select[name="size"]').selectOption("4k");
    await page.locator('form[data-form="image"] input[name="command"]').fill("Create one detailed image with a clear subject and professional composition.");
    await page.locator('form[data-form="image"] textarea[name="prompt"]').fill("cinematic storyboard image, browser smoke test");
    await page.locator('form[data-form="image"] button[type="submit"]').click();
    await page.waitForFunction(() => { const a=document.querySelector("#coraImageResults a.cora-image-open"); const img=a?.querySelector("img"); return a?.href.startsWith("https://qvxlodifxnxzapyzmijh.supabase.co/storage/v1/object/public/cora-generated/") && !a.hasAttribute("target") && img?.complete && img.naturalWidth>0; }, { timeout: 120000 }).catch(async error => { const state = await page.evaluate(() => ({ status: document.querySelector("#coraImageStatus")?.innerText, results: document.querySelector("#coraImageResults")?.innerHTML, errors: document.body.innerText.slice(-1200) })); throw new Error(error.message + " | IMAGE_STATE " + JSON.stringify(state) + " | PAGE_ERRORS " + JSON.stringify(pageErrors)); });
    const mainImageUrl = await page.locator("#coraImageResults a.cora-image-open").first().getAttribute("href");
    assert.ok(mainImageUrl.includes("local-upscale-") && mainImageUrl.endsWith(".webp"), "4K option must use local resize rather than an AI upscaler; url=" + mainImageUrl + "; status=" + await page.locator("#coraImageStatus").textContent());
    assert.ok((await page.locator("#coraImageStatus").textContent()).includes("بزرگ‌نمایی محلی"), "main image generator must disclose local interpolation");
    await page.evaluate(() => { localStorage.setItem("cora.pollinations.last", "0"); localStorage.setItem("cora.ovh.sdxl.last", "0"); localStorage.removeItem("cora.pollinations.blockedUntil"); localStorage.removeItem("cora.ovh.sdxl.blockedUntil"); });

    await page.locator("#closeSettings").click();
    await page.locator('button[aria-label="استودیوی ویدئو"]').click();
    await page.waitForSelector("#cvs.open", { timeout: 15000 }).catch(async error => {
      const state = await page.evaluate(() => ({
        trigger: document.querySelector('button[aria-label="استودیوی ویدئو"]')?.outerHTML || null,
        studio: document.querySelector("#cvs")?.outerHTML.slice(0, 1200) || null,
        hidden: document.querySelector("#settingsDrawer")?.hidden,
        errors: document.body.innerText.slice(-1000)
      }));
      throw new Error(error.message + " | VIDEO_STUDIO_OPEN_STATE " + JSON.stringify(state) + " | PAGE_ERRORS " + JSON.stringify(pageErrors));
    });
    await page.evaluate(() => { localStorage.setItem("cora.pollinations.last", "0"); localStorage.removeItem("cora.pollinations.blockedUntil"); localStorage.removeItem("cora.ovh.sdxl.blockedUntil"); });
    await page.locator('[data-act="add"]').click();
    await page.locator("#sdesc").fill("A cinematic test shot.");
    await page.locator("#sprompt").fill("A cinematic test shot, realistic lighting.");
    await page.locator('[data-act="generate-image"]').click();
    await page.waitForFunction(() => { const a=document.querySelector("#cvs .vprev a.v-image-open"); const img=a?.querySelector("img"); return a?.href.startsWith("https://qvxlodifxnxzapyzmijh.supabase.co/storage/v1/object/public/cora-generated/") && a.target==="_blank" && img?.complete && img.naturalWidth>0; }, { timeout: 120000 });
    await page.evaluate(() => { localStorage.setItem("cora.pollinations.last", "0"); localStorage.setItem("cora.ovh.sdxl.last", "0"); localStorage.removeItem("cora.pollinations.blockedUntil"); localStorage.removeItem("cora.ovh.sdxl.blockedUntil"); });
    const sourceImage = await page.locator("#cvs .vprev a.v-image-open").getAttribute("href");
    await page.locator('[data-act="enhance-image"]').click();
    await page.waitForFunction(source => {
      const a=document.querySelector("#cvs .vprev a.v-image-open");
      return a && a.href.includes("enhanced-") && a.href.endsWith(".webp") && a.href!==source && document.querySelector('[data-act="restore-original"]');
    }, sourceImage, { timeout: 30000 }).catch(async error => {
      const state = await page.evaluate(() => ({
        status: document.querySelector("#vstatus")?.innerText,
        image: document.querySelector("#cvs .vprev a.v-image-open")?.href,
        toast: document.querySelector("#vtoast")?.innerText,
        button: document.querySelector('[data-act="enhance-image"]')?.outerHTML
      }));
      throw new Error(error.message + " | ENHANCE_STATE " + JSON.stringify(state) + " | STORAGE_UPLOADS " + storageUploads + " | PAGE_ERRORS " + JSON.stringify(pageErrors));
    });
    await page.locator('[data-act="restore-original"]').click();
    await page.waitForFunction(source => document.querySelector("#cvs .vprev a.v-image-open")?.href===source, sourceImage, { timeout: 10000 });
    await page.locator('[data-act="restore-original"]').click();
    await page.waitForFunction(() => document.querySelector("#cvs .vprev a.v-image-open")?.href.includes("enhanced-") && document.querySelector("#cvs .vprev a.v-image-open")?.href.endsWith(".webp"), { timeout: 10000 });

    await page.locator('[data-act="add"]').click();
    await page.waitForFunction(() => {
      const saved = JSON.parse(localStorage.getItem("cora-video-studio-v1") || "null");
      return Array.isArray(saved?.shots) && saved.shots.length === 2;
    }, { timeout: 5000 });
    await page.locator("#sdesc").fill("Second storyboard shot.");
    await page.locator("#sprompt").fill("Second cinematic shot, same visual continuity.");
    await page.locator('[data-act="generate-all"]').click();
    await page.waitForFunction(() => {
      const cards = Array.from(document.querySelectorAll("#cvs .vshot"));
      const status = document.querySelector("#vstatus")?.textContent || "";
      const validImages = cards.map(card => {
        const image = card.querySelector("img");
        return !image || (image.complete && image.naturalWidth > 0);
      });
      const storedImages = cards.flatMap(card => Array.from(card.querySelectorAll("img"))).every(image =>
        image.src.startsWith("https://qvxlodifxnxzapyzmijh.supabase.co/storage/v1/object/public/cora-generated/")
      );
      const batchButton = document.querySelector('[data-act="generate-all"]');
      return cards.length === 2 && validImages.every(Boolean) && storedImages &&
        !!batchButton && !batchButton.disabled &&
        /اعتبار|هزینه|رایگان|موتور|در دسترس|ناموفق|سهمیه|آماده|تکمیل|تصویر/.test(status);
    }, { timeout: 120000 }).catch(async error => {
      const state = await page.evaluate(() => ({
        status: document.querySelector("#vstatus")?.textContent,
        cards: Array.from(document.querySelectorAll("#cvs .vshot")).map(card => ({
          images: Array.from(card.querySelectorAll("img")).map(image => ({
            src: image.src, complete: image.complete, naturalWidth: image.naturalWidth
          }))
        })),
        toast: document.querySelector("#vtoast")?.textContent
      }));
      throw new Error(error.message + " | BATCH_STATE " + JSON.stringify(state));
    });

    await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector("#app:not([hidden])", { timeout: 30000 });
    await page.locator('button[aria-label="استودیوی ویدئو"]').click();
    await page.waitForSelector("#cvs.open", { timeout: 15000 });
    await page.waitForFunction(() => {
      const cards = Array.from(document.querySelectorAll("#cvs .vshot"));
      const imgs = Array.from(document.querySelectorAll("#cvs .vshot img"));
      return cards.length === 2 && imgs.length >= 1 &&
        imgs.every(img => img.complete && img.naturalWidth > 0 &&
          img.src.startsWith("https://qvxlodifxnxzapyzmijh.supabase.co/storage/v1/object/public/cora-generated/"));
    }, { timeout: 15000 }).catch(async error => {
      const state = await page.evaluate(() => {
        let saved = null;
        try { saved = JSON.parse(localStorage.getItem("cora-video-studio-v1") || "null"); } catch (e) { saved = { parseError: String(e) }; }
        return {
          status: document.querySelector("#vstatus")?.textContent,
          cards: Array.from(document.querySelectorAll("#cvs .vshot")).map(card => ({
            text: card.textContent?.slice(0, 180),
            images: Array.from(card.querySelectorAll("img")).map(img => ({src: img.src, complete: img.complete, naturalWidth: img.naturalWidth}))
          })),
          savedShots: saved?.shots?.map(shot => ({title: shot.title, image: shot.image, originalImage: shot.originalImage})),
          storageKeys: Object.keys(localStorage).filter(key => key.includes("video-studio"))
        };
      });
      throw new Error(error.message + " | RELOAD_PERSISTENCE_STATE " + JSON.stringify(state));
    });

    assert.ok(interpretedInputs.length >= 7, "main image and every storyboard image must pass through the semantic interpreter");
    for (const requiredPrompt of ["cinematic storyboard image, browser smoke test", "A cinematic test shot, realistic lighting.", "Second cinematic shot, same visual continuity."]) assert.ok(interpretedInputs.some(input => input.includes(requiredPrompt)), "semantic interpreter missed a generated image prompt: " + requiredPrompt);
    assert.ok(lastGeneratedPrompt.trim().startsWith("SEMANTIC_TRANSLATION:"), "the AI Horde fallback must receive the interpreted semantic prompt; submissions=" + aiHordeSubmissions + ", OVH=" + ovhRequests + ", Pollinations=" + pollinationsRequests + ", prompts=" + JSON.stringify(interpretedInputs) + ", received=" + lastGeneratedPrompt.slice(0,240));
    assert.equal(ovhRequests, 3, "OVH SDXL must serve the main and first storyboard images before the simulated outage");
    assert.equal(pollinationsRequests, 1, "the OVH outage must fall back to Pollinations Classic once, then fail over on FREE_LIMIT");
    assert.equal(aiHordeSubmissions, 1, "the rate-limited image must attempt the free-only AI Horde fallback once");
    assert.equal(asyncJobs, 0, "a nonzero 8-Kudos quote must never create a job");
    assert.deepEqual(pageErrors, [], "the live app should not throw browser runtime errors");
    console.log("EMBEDDED_PROVIDER_FRAME_RESULTS", JSON.stringify(externalFrameResults));
    console.log("EMBEDDED_PROVIDER_FRAME_ERRORS", JSON.stringify(providerFrameErrors));
    assert.equal(upscaleRequests, 0, "local resize must not call the unavailable AI upscaler");
    assert.equal(storageUploads, 4, "main image, main local resize, storyboard image, and storyboard local resize must be stored");
    console.log("IMAGE_GENERATOR_BROWSER_OK", JSON.stringify({ viewport: "412x915", face: { renderer: faceInfo.renderer, particleCount: faceInfo.particleCount, morphTargets: faceInfo.morphNames.length, hairMotionEnabled: faceInfo.hairMotionEnabled }, ovhRequests, pollinationsRequests, semanticInterpretations: interpretedInputs.length, successfulOvhImages: 2, aiHordeQuoteRefusals: aiHordeSubmissions, hordeJobsCreated: asyncJobs, storyboardCards: 2, localResize: true, storageUploads, originalComparison: true, persistence: true }));
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
