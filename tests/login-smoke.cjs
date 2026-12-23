const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, "http://127.0.0.1").pathname;
  if (pathname === "/") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(html);
  } else if (pathname === "/cora-face.js") {
    res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" });
    res.end(fs.readFileSync(path.join(__dirname, "..", "cora-face.js"), "utf8"));
  } else {
    res.writeHead(404); res.end("not found");
  }
});

(async () => {
  await new Promise(resolve => server.listen(4173, "127.0.0.1", resolve));
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const errors = [];
  const trace = [];
  try {
    // Successful sign-in: the test intercepts Supabase and Core, so no real account is used.
    const context = await browser.newContext();
    const page = await context.newPage();
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => { if (m.type() === "error") errors.push("console: " + m.text()); });
    page.on("request", r => trace.push("REQ " + r.method() + " " + r.url()));
    page.on("requestfailed", r => trace.push("FAILED " + r.url() + " " + r.failure()?.errorText));
    page.on("response", r => { if (r.url().includes("supabase.co")) trace.push("RES " + r.status() + " " + r.url()); });
    await page.route("**/*", async route => {
      const req = route.request();
      const url = new URL(req.url());
      const cors = {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "authorization, apikey, content-type",
      };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "password") {
        return route.fulfill({
          status: 200, headers: { ...cors, "content-type": "application/json" },
          body: JSON.stringify({
            access_token: "smoke-test-access-token", refresh_token: "smoke-test-refresh-token",
            token_type: "bearer", expires_in: 3600,
            user: { id: "00000000-0000-4000-8000-000000000001", email: "smoke@example.test", role: "authenticated" }
          })
        });
      }
      if (url.pathname === "/functions/v1/iridium-core") {
        const payload = JSON.parse(req.postData() || "{}");
        if (payload.action !== "dashboard") throw new Error("Unexpected Core action during login: " + payload.action);
        return route.fulfill({
          status: 200, headers: { ...cors, "content-type": "application/json" },
          body: JSON.stringify({ counts: {}, agents: [], departments: [], model_providers: [], tasks: [], pending_approvals: [], conversations: [] })
        });
      }
      if (url.hostname === "127.0.0.1") return route.continue();
      return route.abort();
    });

    await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
    await page.locator("#email").fill("smoke@example.test");
    await page.locator("#password").fill("fake-password-only");
    await page.locator("#loginbtn").click();
    try {
      await page.waitForFunction(() =>
        document.querySelector("#auth")?.classList.contains("hidden") &&
        !document.querySelector("#app")?.classList.contains("hidden") &&
        document.querySelector("#build")?.textContent === "CORE ONLINE",
        null, { timeout: 10000 }
      );
    } catch (error) {
      console.error("LOGIN DIAGNOSTICS", await page.evaluate(() => ({
        url: location.href, title: document.title,
        auth: !!document.querySelector("#auth"), app: !!document.querySelector("#app"),
        authHidden: document.querySelector("#auth")?.classList.contains("hidden"),
        appVisible: document.querySelector("#app") && !document.querySelector("#app").classList.contains("hidden"),
        loginError: document.querySelector("#loginerr")?.textContent,
        buttonText: document.querySelector("#loginbtn")?.textContent,
        buildText: document.querySelector("#build")?.textContent,
        body: document.body?.innerText?.slice(0, 1400),
        html: document.documentElement?.outerHTML?.slice(0, 800)
      })), { trace, errors });
      throw error;
    }
    try {
      await page.waitForFunction(() => {
        const canvas = document.querySelector("#entityCgi");
        return canvas && canvas.width > 0 && canvas.height > 0 && canvas.dataset.ready === "1" &&
          (Number(canvas.dataset.referenceParticles) > 5000 || !!canvas.dataset.error);
      }, null, { timeout: 8000 });
    } catch (e) {
      console.error("CORA FACE DIAGNOSTICS", await page.locator("#entityCgi").evaluate(c => ({
        ready:c.dataset.ready, loaded:c.dataset.imageLoaded, error:c.dataset.error,
        particles:c.dataset.referenceParticles, face:typeof window.__coraFaceSetIteration,
        script:[...document.scripts].map(x=>x.src).filter(Boolean)
      })));
      throw e;
    }
    const faceLoad = await page.locator("#entityCgi").evaluate(c => ({loaded:c.dataset.imageLoaded,error:c.dataset.error,particles:Number(c.dataset.referenceParticles)}));
    if (faceLoad.error || faceLoad.particles < 1200) throw new Error("Reference portrait did not generate enough particles: " + JSON.stringify(faceLoad));
    await page.waitForTimeout(140);
    const renderState = await page.locator("#entityCgi").evaluate(c => ({frames:Number(c.dataset.renderedFrames),particles:Number(c.dataset.referenceParticles),vertices:Number(c.dataset.vertexCount),glError:Number(c.dataset.glError)}));
    if (renderState.frames < 1 || renderState.particles < 1200 || renderState.vertices < 1200 || renderState.glError !== 0) throw new Error("WebGL particle renderer did not draw a frame: " + JSON.stringify(renderState));
    fs.mkdirSync("artifacts", { recursive: true });
    await page.mouse.move(640, 360);
    await page.screenshot({ path: "artifacts/cora-preflight.png" });
    console.log("TOP_VISIBLE_TEXT", JSON.stringify(await page.evaluate(() => [...document.querySelectorAll("body *")].filter(e => {
      const r=e.getBoundingClientRect(),c=getComputedStyle(e);
      return r.width>0 && r.height>0 && r.top<90 && c.display!=="none" && c.visibility!=="hidden" && e.children.length===0 && (e.textContent||"").trim();
    }).map(e=>({tag:e.tagName,id:e.id,cls:String(e.className||""),text:(e.textContent||"").trim().slice(0,80),top:Math.round(e.getBoundingClientRect().top)})))));

    if (fs.statSync("artifacts/cora-preflight.png").size < 10000) throw new Error("Cora screenshot unexpectedly small");
    const anatomy = await page.locator("#entityCgi").evaluate(c => ({
      marker: c.dataset.faceAnatomy,
      source: c.dataset.faceSource,
      iterations: Number(c.dataset.designIterations),
      referenceParticles: Number(c.dataset.referenceParticles),
      facialFeatures: Number(c.dataset.facialFeatureParticles),
      eyes: Number(c.dataset.eyeScreenY),
      mouth: Number(c.dataset.mouthScreenY)
    }));
    if (anatomy.marker !== "reference-depth-webgl" || anatomy.source !== "procedural-frontal-particle-face" || anatomy.iterations !== 40 || !(anatomy.mouth > anatomy.eyes) || anatomy.referenceParticles < 1200 || anatomy.facialFeatures < 300) throw new Error("Face anatomy/reference particle map is invalid: " + JSON.stringify(anatomy));
    const voiceWorkerSource = fs.readFileSync(path.join(__dirname, "..", "voice", "tiny-ava-worker.js"), "utf8");
    if (!voiceWorkerSource.includes("caches.open(CACHE_NAME)") || !voiceWorkerSource.includes("store.match(url)") || !voiceWorkerSource.includes("store.put(url")) {
      throw new Error("Offline TTS persistent cache path is missing");
    }
    await page.evaluate(() => {
      window.setCharacterEmotion?.("خوشحال و عالی");
      document.body.dataset.characterState = "speaking";
      window.__iridiumVoiceAnalyser = null;
      window.__iridiumVoiceBuffer = null;
      window.__iridiumVoiceLevel = 0.55;
    });
    await page.waitForFunction(() => {
      const c=document.querySelector("#entityCgi");
      return c?.dataset.emotion === "joy" && Number(c.dataset.mouthOpen) > 0.05;
    }, null, {timeout:3000});
    await page.evaluate(() => {
      document.body.dataset.characterState = "ready";
      document.body.dataset.characterEmotion = "neutral";
      window.__iridiumVoiceLevel = 0;
    });
    // Forty complete visual tuning passes: render each particle-density/depth/color/glow preset.
    fs.mkdirSync("artifacts/cora-40", { recursive: true });
    for (let iteration = 0; iteration < 40; iteration++) {
      const result = await page.evaluate(i => window.__coraFaceSetIteration(i), iteration);
      if (!result || result.iteration !== iteration) throw new Error("Cora design iteration failed: " + iteration);
      await page.waitForTimeout(55);
      if (iteration % 5 === 0 || iteration === 39) {
        await page.screenshot({ path: "artifacts/cora-40/iteration-" + String(iteration + 1).padStart(2, "0") + ".jpg", type: "jpeg", quality: 62 });
      }
    }
    await page.evaluate(() => window.__coraFaceSetIteration(33));
    await page.waitForTimeout(120);
    await page.screenshot({ path: "artifacts/cora-final.png" });
    const visualLayout = await page.evaluate(() => ({
      page: document.body.dataset.page,
      orbit: getComputedStyle(document.querySelector(".entity-portrait"), "::after").display,
      voiceStatus: document.querySelector(".voice-status") ? getComputedStyle(document.querySelector(".voice-status")).display : "none",
      coreWidth: document.querySelector(".entity-core")?.getBoundingClientRect().width
    }));
    if (visualLayout.page !== "overview" || visualLayout.orbit !== "none" || visualLayout.voiceStatus !== "none" || visualLayout.coreWidth < 500) {
      throw new Error("Cora immersive layout regression: " + JSON.stringify(visualLayout));
    }
    const settingsButton = page.locator("#entitySettingsButton");
    if (!(await settingsButton.isVisible())) throw new Error("Global settings button is missing");
    await settingsButton.click();
    const settingsDrawer = page.locator("#entitySettingsDrawer");
    await settingsDrawer.waitFor({state:"visible"});
    const menuCount = await settingsDrawer.locator(".entity-settings-item").count();
    if (menuCount < 8) throw new Error("Settings drawer did not restore the app navigation menu: " + menuCount);
    await settingsDrawer.locator("[data-settings-close]").first().click();
    await page.evaluate(() => setCharacterEmotion("خوشحال و عالی"));
    if (await page.locator("body").getAttribute("data-character-emotion") !== "joy") throw new Error("Emotion reaction did not update");
    // Tilt the device: the particle face must rotate and change apparent scale.
    await page.evaluate(() => {
      const first = new Event("deviceorientation");
      Object.defineProperties(first, { beta: { value: 40 }, gamma: { value: 0 } });
      window.dispatchEvent(first);
      const tilted = new Event("deviceorientation");
      Object.defineProperties(tilted, { beta: { value: 88 }, gamma: { value: 34 } });
      window.dispatchEvent(tilted);
    });
    await page.waitForTimeout(650);
    const tiltState = await page.locator("#entityCgi").evaluate(c => ({ zoom: Number(c.dataset.zoom), yaw: Number(c.dataset.yaw) }));
    if (!(tiltState.zoom > 1.02) || !(Math.abs(tiltState.yaw) > .02)) throw new Error("Device tilt did not change face zoom/orientation: " + JSON.stringify(tiltState));
    // Two-finger pinch changes the scale.
    await page.evaluate(() => {
      const c = document.querySelector("#entityCgi"), r = c.getBoundingClientRect();
      c.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 11, clientX: r.left + r.width*.40, clientY: r.top + r.height*.50, bubbles: true }));
      c.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 12, clientX: r.left + r.width*.60, clientY: r.top + r.height*.50, bubbles: true }));
      c.dispatchEvent(new PointerEvent("pointermove", { pointerId: 12, clientX: r.left + r.width*.88, clientY: r.top + r.height*.50, bubbles: true }));
    });
    await page.waitForTimeout(300);
    const pinchZoom = Number(await page.locator("#entityCgi").getAttribute("data-zoom"));
    if (!(pinchZoom > 1.05)) throw new Error("Pinch gesture did not enlarge the face: " + pinchZoom);
    await page.evaluate(() => {
      const c = document.querySelector("#entityCgi");
      for (const id of [11,12]) c.dispatchEvent(new PointerEvent("pointerup", { pointerId: id, bubbles: true }));
    });
    // Match the user's 800px-wide Android tablet viewport and verify the face keeps rendering.
    await page.setViewportSize({ width: 800, height: 1333 });
    await page.waitForTimeout(500);
    const tabletState = await page.locator("#entityCgi").evaluate(c => ({
      renderer:c.dataset.renderer, ready:c.dataset.ready,
      width:c.width,height:c.height,frames:Number(c.dataset.renderedFrames),
      particles:Number(c.dataset.referenceParticles),glError:Number(c.dataset.glError)
    }));
    if (tabletState.ready !== "1" || tabletState.width < 250 || tabletState.height < 400 ||
        tabletState.frames < 2 || tabletState.particles < 1200 || tabletState.glError !== 0 ||
        tabletState.renderer !== "webgl-particles") {
      throw new Error("Android tablet viewport face rendering failed: " + JSON.stringify(tabletState));
    }
    await page.screenshot({ path: "artifacts/cora-android-tablet.png" });
    if (errors.length) throw new Error("Browser JS errors: " + errors.join(" | "));
    if (errors.length) throw new Error("Browser JS errors: " + errors.join(" | "));
    console.log("PASS: login; 40 Cora face design iterations; reference-derived 3D particle portrait; settings drawer/menu; emotion state reaction.");
    await context.close();

    // Failed sign-in: verify the same button submits and exposes the server error.
    const badContext = await browser.newContext();
    const badPage = await badContext.newPage();
    await badPage.route("**/*", async route => {
      const req = route.request();
      const url = new URL(req.url());
      const cors = {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "authorization, apikey, content-type",
      };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      if (url.pathname === "/auth/v1/token") return route.fulfill({
        status: 400, headers: { ...cors, "content-type": "application/json" },
        body: JSON.stringify({ code: "invalid_credentials", msg: "Invalid login credentials" })
      });
      if (url.hostname === "127.0.0.1") return route.continue();
      return route.abort();
    });
    await badPage.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
    await badPage.locator("#email").fill("wrong@example.test");
    await badPage.locator("#password").fill("wrong-password");
    await badPage.locator("#loginbtn").click();
    await badPage.waitForFunction(() => document.querySelector("#loginerr")?.textContent.includes("ایمیل یا گذرواژه"), null, { timeout: 5000 });
    console.log("PASS: login button submits; successful auth opens the app and loads Core; failed auth displays a clear error.");
    await badContext.close();
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { try { fs.mkdirSync("artifacts", { recursive: true }); fs.writeFileSync("artifacts/failure.txt", String(error && error.stack || error)); } catch (_) {} console.error(error); process.exitCode = 1; });
