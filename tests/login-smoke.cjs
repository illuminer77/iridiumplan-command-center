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
  } else if (pathname === "/iridium-ecosystem.js") {
    res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" });
    res.end(fs.readFileSync(path.join(__dirname, "..", "iridium-ecosystem.js"), "utf8"));
  } else {
    res.writeHead(404); res.end("not found");
  }
});

(async () => {
  await new Promise(resolve => server.listen(4173, "127.0.0.1", resolve));
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const errors = [];
  const trace = [];
  const ecosystemProjects = [];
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
      if (url.pathname === "/functions/v1/cora-face-reference") {
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="426" viewBox="0 0 320 426"><defs><radialGradient id="skin"><stop offset="0" stop-color="#f0e7dc"/><stop offset=".72" stop-color="#9da9ba"/><stop offset="1" stop-color="#202a3b"/></radialGradient></defs><rect width="320" height="426" fill="#030611"/><path d="M160 18 C83 18 52 85 54 185 C56 300 105 399 160 408 C215 399 264 300 266 185 C268 85 237 18 160 18Z" fill="url(#skin)"/><path d="M85 170 Q120 142 147 170 M173 170 Q200 142 235 170" fill="none" stroke="#111827" stroke-width="10" stroke-linecap="round"/><ellipse cx="116" cy="194" rx="25" ry="10" fill="#0a1020"/><ellipse cx="204" cy="194" rx="25" ry="10" fill="#0a1020"/><ellipse cx="116" cy="194" rx="7" ry="7" fill="#dce9f7"/><ellipse cx="204" cy="194" rx="7" ry="7" fill="#dce9f7"/><path d="M160 195 Q145 250 155 267 Q160 276 176 267" fill="none" stroke="#39465a" stroke-width="10" stroke-linecap="round"/><path d="M125 315 Q160 292 195 315 Q160 350 125 315Z" fill="#172033"/><path d="M128 314 Q160 301 192 314" fill="none" stroke="#f0d5d1" stroke-width="5" stroke-linecap="round"/><path d="M125 95 Q160 70 195 95" fill="none" stroke="#d7e0ee" stroke-width="5" opacity=".6"/></svg>';
        return route.fulfill({
          status: 200, headers: { ...cors, "content-type": "application/json" },
          body: JSON.stringify({ ok: true, model: "gemini-3.1-flash-image-test", mime_type: "image/svg+xml", image_data: Buffer.from(svg).toString("base64") })
        });
      }
      if (url.pathname === "/functions/v1/iridium-voice") {
        return route.fulfill({
          status: 200, headers: { ...cors, "content-type": "application/json" },
          body: JSON.stringify({ ok: true, configured: true, provider: "Soniox TTS", language: "fa" })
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
      if (url.pathname === "/functions/v1/iridium-ecosystem") {
        const payload = JSON.parse(req.postData() || "{}");
        if (payload.action === "dashboard") return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ ok:true, projects:ecosystemProjects, agents:[], agent_memory:[], account:{balance:0,lifetime_earned:0,lifetime_spent:0}, transactions:[], audit:[], providers:[] }) });
        if (payload.action === "project_create") {
          const project = { id:"project-smoke-1", name:payload.name, description:payload.description||"", status:"active", objectives:payload.objectives||[], created_at:new Date().toISOString(), updated_at:new Date().toISOString() };
          ecosystemProjects.push(project);
          return route.fulfill({ status:200, headers:{...cors,"content-type":"application/json"}, body:JSON.stringify({ok:true,project}) });
        }
        if (payload.action === "project_update") {
          const project=ecosystemProjects.find(x=>x.id===payload.id);if(project)project.status=payload.status;
          return route.fulfill({ status:200, headers:{...cors,"content-type":"application/json"}, body:JSON.stringify({ok:true,project}) });
        }
        return route.fulfill({ status:200, headers:{...cors,"content-type":"application/json"}, body:JSON.stringify({ok:true,memory:[]}) });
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
          Number(canvas.dataset.referenceParticles) > 1200 && canvas.dataset.renderer === "depth-projected-3d-particles" && canvas.dataset.refinementPasses === "14";
      }, null, { timeout: 8000 });
    } catch (e) {
      console.error("CORA FACE DIAGNOSTICS", await page.locator("#entityCgi").evaluate(c => ({
        ready:c.dataset.ready, particles:c.dataset.referenceParticles, renderer:c.dataset.renderer,
        script:[...document.scripts].map(x=>x.src).filter(Boolean)
      })));
      throw e;
    }
    await page.waitForFunction(() => document.querySelector("#entityCgi")?.dataset.geminiFace === "applied", null, { timeout: 10000 });
    const geminiState = await page.locator("#entityCgi").evaluate(c => ({face:c.dataset.geminiFace,layer:c.dataset.anatomyLayer,particles:Number(c.dataset.referenceParticles)}));
    if (geminiState.face !== "applied" || !geminiState.layer.includes("gemini-image-sampled") || geminiState.particles < 1800) throw new Error("Gemini image was not converted into the live particle face: " + JSON.stringify(geminiState));
    const faceFrame = await page.locator("#entityCgi").evaluate(c => ({
      top:Number(c.dataset.faceTop),bottom:Number(c.dataset.faceBottom),centerX:Number(c.dataset.faceCenterX),
      width:innerWidth,height:innerHeight
    }));
    if (!(faceFrame.top >= faceFrame.height*.04 && faceFrame.bottom <= faceFrame.height*.96 && Math.abs(faceFrame.centerX-faceFrame.width/2) < faceFrame.width*.03)) {
      throw new Error("Cora full head is cropped or off-center: " + JSON.stringify(faceFrame));
    }
    const faceLoad = await page.locator("#entityCgi").evaluate(c => ({renderer:c.dataset.renderer,particles:Number(c.dataset.referenceParticles)}));
    if (faceLoad.renderer !== "depth-projected-3d-particles" || faceLoad.particles < 1200) throw new Error("Cora 3D particle portrait did not generate enough points: " + JSON.stringify(faceLoad));
    await page.waitForTimeout(220);
    const renderState = await page.locator("#entityCgi").evaluate(c => ({frames:Number(c.dataset.renderedFrames),motion:c.dataset.particleMotion,particles:Number(c.dataset.referenceParticles)}));
    if (renderState.frames < 2 || renderState.motion !== "orbital-depth-flow" || renderState.particles < 1200) throw new Error("3D particle renderer did not animate: " + JSON.stringify(renderState));
    fs.mkdirSync("artifacts", { recursive: true });
    await page.mouse.move(640, 360);
    await page.screenshot({ path: "artifacts/cora-preflight.png" });
    console.log("TOP_VISIBLE_TEXT", JSON.stringify(await page.evaluate(() => [...document.querySelectorAll("body *")].filter(e => {
      const r=e.getBoundingClientRect(),c=getComputedStyle(e);
      return r.width>0 && r.height>0 && r.top<90 && c.display!=="none" && c.visibility!=="hidden" && e.children.length===0 && (e.textContent||"").trim();
    }).map(e=>({tag:e.tagName,id:e.id,cls:String(e.className||""),text:(e.textContent||"").trim().slice(0,80),top:Math.round(e.getBoundingClientRect().top)})))));

    if (fs.statSync("artifacts/cora-preflight.png").size < 10000) throw new Error("Cora screenshot unexpectedly small");
    const anatomy = await page.locator("#entityCgi").evaluate(c => ({
      marker: c.dataset.renderer, particles: Number(c.dataset.referenceParticles),
      ready: c.dataset.ready, width: c.width, height: c.height,
      motion:c.dataset.particleMotion
    }));
    if (anatomy.marker !== "depth-projected-3d-particles" || anatomy.ready !== "1" || anatomy.particles < 1200 || anatomy.width < 250 || anatomy.height < 300 || anatomy.motion !== "orbital-depth-flow") throw new Error("Cora 3D frontal particle map is invalid: " + JSON.stringify(anatomy));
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
      return document.querySelector("#entityCgi")?.dataset.emotion === "joy" && Number(document.querySelector("#entityCgi")?.dataset.mouthOpen) > 0.005;
    }, null, {timeout:3000});
    await page.evaluate(() => {
      document.body.dataset.characterState = "ready";
      document.body.dataset.characterEmotion = "neutral";
      window.__iridiumVoiceLevel = 0;
    });
    await page.waitForTimeout(250);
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
    const faceOnly = await page.evaluate(() => ({
      canvasVisible: (() => { const r=document.querySelector("#entityCgi").getBoundingClientRect(); return r.width>=innerWidth*.95 && r.height>=innerHeight*.95 && Math.abs(r.x)<2 && Math.abs(r.y)<2; })(),
      canvasRect: (() => { const r=document.querySelector("#entityCgi").getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height,iw:innerWidth,ih:innerHeight}; })(),
      hidden: [".side",".top",".entity-head",".entity-copy",".entity-facts",".entity-extra"].every(sel => getComputedStyle(document.querySelector(sel)).display==="none"),
      composer: (() => { const r=document.querySelector(".entity-composer").getBoundingClientRect(); return {display:getComputedStyle(document.querySelector(".entity-composer")).display,width:r.width,bottom:r.bottom}; })(),
      chatVisible: getComputedStyle(document.querySelector(".entity-chat")).display!=="none",
      viewportHeight: innerHeight,
      viewportWidth: innerWidth,
      coreWidth: document.querySelector(".entity-core")?.getBoundingClientRect().width
    }));
    if (!faceOnly.canvasVisible || !faceOnly.hidden || faceOnly.coreWidth < faceOnly.viewportWidth*.95 || faceOnly.composer.display === "none" || faceOnly.composer.width < 280 || faceOnly.composer.bottom > faceOnly.viewportHeight || !faceOnly.chatVisible) {
      throw new Error("Cora face-only immersive layout regression: " + JSON.stringify(faceOnly));
    }
    await page.locator("#ecoLaunch").click();
    await page.waitForFunction(() => document.querySelector("#iridiumEcosystem")?.classList.contains("open"));
    await page.locator("#iridiumEcosystem [data-form=\"project\"] input[name=\"name\"]").fill("IRIDIUMPLAN smoke project");
    await page.locator("#iridiumEcosystem [data-form=\"project\"] button").click();
    await page.getByText("IRIDIUMPLAN smoke project", { exact: true }).waitFor({ timeout: 5000 });
    await page.locator("#iridiumEcosystem [data-set-active-project=\"project-smoke-1\"]").click();
    const activeProject = await page.evaluate(() => localStorage.getItem("iridium_active_project"));
    if (activeProject !== "project-smoke-1") throw new Error("CORA project context was not persisted");
    await page.locator("#ecoClose").click();

    await page.evaluate(() => setCharacterEmotion("خوشحال و عالی"));
    if (await page.locator("body").getAttribute("data-character-emotion") !== "joy") throw new Error("Emotion reaction did not update");
    // Pointer tracking must respond without requiring WebGL or device sensors.
    await page.locator("#entityCgi").dispatchEvent("pointermove", { pointerId: 21, clientX: 640, clientY: 360, bubbles: true });
    await page.waitForTimeout(120);
    const pointerState = await page.locator("#entityCgi").evaluate(c => ({ ready:c.dataset.ready, frames:Number(c.dataset.renderedFrames), yaw:Number(c.dataset.yaw) }));
    if (pointerState.ready !== "1" || pointerState.frames < 2 || !Number.isFinite(pointerState.yaw)) throw new Error("3D particle portrait stopped after pointer interaction: " + JSON.stringify(pointerState));
    // Match the user's 800px-wide Android tablet viewport and verify the face keeps rendering.
    await page.setViewportSize({ width: 800, height: 1333 });
    await page.waitForTimeout(500);
    const tabletState = await page.locator("#entityCgi").evaluate(c => ({
      renderer:c.dataset.renderer, ready:c.dataset.ready,
      width:c.width,height:c.height,frames:Number(c.dataset.renderedFrames),particles:Number(c.dataset.referenceParticles),
      motion:c.dataset.particleMotion
    }));
    if (tabletState.ready !== "1" || tabletState.width < 250 || tabletState.height < 300 ||
        tabletState.frames < 2 || tabletState.particles < 1200 ||
        tabletState.renderer !== "depth-projected-3d-particles" || tabletState.motion !== "orbital-depth-flow") {
      throw new Error("Android tablet viewport face rendering failed: " + JSON.stringify(tabletState));
    }
    await page.screenshot({ path: "artifacts/cora-android-tablet.png" });
    if (errors.length) throw new Error("Browser JS errors: " + errors.join(" | "));
    if (errors.length) throw new Error("Browser JS errors: " + errors.join(" | "));
    console.log("PASS: login; full-framed 3D particle face; 14 refinement passes; pointer interaction; emotion reaction; face-centered interface; compact chat and voice controls; no dashboard chrome.");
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
