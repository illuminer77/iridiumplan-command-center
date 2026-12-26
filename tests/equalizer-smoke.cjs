"use strict";
const fs = require("node:fs");
const assert = require("node:assert/strict");
const read = p => fs.readFileSync(p, "utf8");
const html = read("index.html");
const app = read("app.js");
const css = read("app.css");
const eco = read("iridium-ecosystem.js");

assert.match(html, /id="coraEqualizer"/, "index must include the radial equalizer canvas");
assert.match(html, /const TAU= Math\.PI\*2|const TAU=Math\.PI\*2/, "inline renderer must define its radial geometry");
for (const method of ["mount", "destroy", "setState", "setEmotion", "setVoiceLevel", "setSpeechText", "setSpeechProgress", "getDebugInfo"]) {
  assert.match(html, new RegExp(method + "\\s*\\("), "renderer API missing: " + method);
}
assert.match(html, /window\.CoraFace\s*=\s*\{/, "legacy controller API must remain available");
assert.match(app, /window\.CoraFace\.mount/, "app must mount the renderer after login");
assert.match(app, /window\.CoraFace\.setVoiceLevel/, "voice analyser must drive equalizer level");
assert.match(app, /window\.CoraFace\.destroy/, "renderer must stop on logout");
assert.match(css, /\.equalizer-stage/, "equalizer layout styles missing");
assert.match(css, /grid-template-columns:minmax\(0,1\.08fr\)/, "desktop split layout missing");
assert.match(eco, /iridiumEcosystem/, "ecosystem panel must remain available");
assert.doesNotMatch(html, /cora-face\.js|cora-particles\.js|cora-avatar-fbx\.js|entityCgi/i, "retired face renderer must not be loaded");
assert.doesNotMatch(css, /\.cora-portrait-photo|\.cora-canvas\s*\{/, "retired face styles must be removed");
console.log("PASS: CORA radial equalizer, voice API, responsive layout and ecosystem wiring.");
