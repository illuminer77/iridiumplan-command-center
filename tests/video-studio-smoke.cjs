const fs=require("node:fs");
const assert=require("node:assert/strict");
const html=fs.readFileSync("index.html","utf8");
const js=fs.readFileSync("cora-video-studio.js","utf8");
assert.match(html,/cora-video-studio\.js/);
assert.match(html,/id="settingsButton"/);
for(const feature of ["captureStream","MediaRecorder","localStorage","data-shot","syncFields","saveLocal","ratio===","AbortSignal.timeout"]) assert.ok(js.includes(feature),"missing: "+feature);
assert.match(js,/action:"chat",prompt:ask,stream:false/);
assert.match(js,/Authorization/);
assert.match(js,/p\.ratio===.*selected/);
assert.match(js,/startsWith\("data:image\//);

// Image Generator integration: the free base tier must be the default.
const app=fs.readFileSync("app.js","utf8");
assert.match(html,/id="imageGeneratorButton"/);
assert.match(app,/\$\("imageGeneratorButton"\)\.addEventListener\("click", function \(\) \{ openSettings\(\); activeControlTab = "images"; renderControl\(\); \}\)/);
assert.match(app,/const selected = String\(data\.size \|\| "1k"\)/);\nassert.match(app,/imageApi\("check"/);\nassert.match(app,/imageApi\("status"/);
assert.match(app,/\{value:"1k",label:"پایهٔ رایگان · تا 1024px"\}/);
assert.match(app,/\{value:"4k",label:"ارتقای اختیاری ×4 · ممکن است به Kudos نیاز داشته باشد"\}/);
assert.match(js,/async function generateShotImage\(index=n\)/);
assert.match(js,/imageCall\("submit"/);
assert.match(js,/imageCall\("check"/);\nassert.match(js,/imageCall\("status"/);
assert.match(js,/p\.shots\[index\]\.image=imageUrl/);
assert.match(js,/async function generateAllShotImages\(\)/);

new Function(js);
console.log("CORA Video Studio syntax and regression checks passed");