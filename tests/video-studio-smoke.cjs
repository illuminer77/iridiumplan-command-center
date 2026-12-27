// Regression coverage for the free image pipeline, exact-count panel composer, and local-only resizing.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const html = fs.readFileSync("index.html", "utf8");
const app = fs.readFileSync("app.js", "utf8");
const studio = fs.readFileSync("cora-video-studio.js", "utf8");
const edge = fs.readFileSync("supabase/functions/cora-image-generator/index.ts", "utf8");

assert.ok(html.includes("app.js?v=20261228-exact-stage-composite-v12"));
assert.ok(html.includes("cora-video-studio.js?v=20261228-panel-fallback-guard-v2"));
assert.match(html, /id="settingsButton"/);
assert.match(html, /id="imageGeneratorButton"/);

assert.match(app, /async function prepareImagePlan/);
assert.match(app, /async function prepareImagePrompt/);
assert.match(app, /async function generatePanelComposite/);
assert.match(app, /async function composePanelBlobs/);
assert.match(app, /async function generateImagePlan/);
assert.match(app, /returnBlob: true/);
assert.match(app, /compilePlan: prepareImagePlan/);
assert.match(app, /composePanels: composePanelBlobs/);
assert.match(app, /panels\.length !== requestedCount/);
assert.match(app, /async function upscaleImageLocally/);
assert.match(app, /imageSmoothingQuality = "high"/);
assert.match(app, /local-upscale-/);
assert.match(app, /تا 3072px · بزرگ‌نمایی محلی/);
assert.match(app, /imageApi\("interpret_prompt"/);
assert.ok(app.includes("image.pollinations.ai/prompt"));
assert.match(app, /Pollinations Classic · Sana/);
assert.doesNotMatch(app, /imageApi\("(?:refine_submit|upscale_submit|upscale_status)"/);
assert.doesNotMatch(app, /controlSelect\("بازسازی اضافی"/);
assert.doesNotMatch(app, /\bpasses\b/);
assert.doesNotMatch(app, /nologo/);
assert.match(app, /AI Horde فقط در صورت اعلام هزینه صفر استفاده می‌شود/);

assert.match(studio, /captureStream/);
assert.match(studio, /MediaRecorder/);
assert.match(studio, /async function generateAllShotImages\(\)/);
assert.match(studio, /async function enhanceShotImage\(index=n\)/);
assert.match(studio, /imageSmoothingQuality="high"/);
assert.match(studio, /storage\.upload\(storagePath,blob/);
assert.match(studio, /method:"local-resample"/);
assert.match(studio, /if\(fromBatch\)throw e/);
assert.match(studio, /let batchError=null/);
assert.match(studio, /window\.CoraImageEngine\.generate/);
assert.match(studio, /PANEL_SEQUENCE_FAILED/);
assert.doesNotMatch(studio, /imageCall\("(?:upscale_submit|upscale_status)"/);

assert.match(edge, /action==="interpret_prompt"/);
assert.match(edge, /https:\/\/api\.kilo\.ai\/api\/gateway\/chat\/completions/);
assert.match(edge, /nvidia\/nemotron-3\.5-super-vl:free/);
assert.match(edge, /max_tokens:2048/);
assert.match(edge, /reasoning:\{effort:"none"\}/);
assert.match(edge, /requestBody\.response_format=\{type:"json_object"\}/);
assert.match(edge, /requestedCount>=2&&requestedCount<=10/);
assert.match(edge, /rawPanels\.length!==requestedCount/);
assert.match(edge, /seenPrompts/);
assert.match(edge, /butterflyTitles/);
assert.match(edge, /title_fa/);
assert.match(edge, /panels\.push\(\{title,image_prompt:panelPrompt\}\)/);
assert.match(edge, /requested_count:requestedCount/);
assert.match(edge, /cost:0/);
assert.match(edge, /quoted!==0/);
assert.doesNotMatch(edge, /async function generatePollinationsClassic/);
assert.doesNotMatch(edge, /https:\/\/image\.pollinations\.ai\/prompt\//);

new Function(app);
new Function(studio);
console.log("CORA exact-count image planning, deterministic panel composition, free generation, and local resize checks passed");
