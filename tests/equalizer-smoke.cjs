"use strict";
const fs = require("node:fs");
const assert = require("node:assert/strict");
const read = p => fs.readFileSync(p, "utf8");
const html = read("index.html");
const app = read("app.js");
const css = read("app.css");
const eco = read("iridium-ecosystem.js");

assert.match(html, /id="entityCgi"/, "main app must contain the real 3D face canvas");
assert.match(html, /cora-face\.js/, "main app must load the WebGL face renderer");
assert.doesNotMatch(html, /coraEqualizer|CORA core: radial voice visualizer/, "retired radial equalizer must not replace the face");
for (const method of ["mount", "destroy", "setState", "setEmotion", "setVoiceLevel", "setSpeechText", "setSpeechProgress", "getDebugInfo"]) {
  assert.match(fs.readFileSync("cora-face.js", "utf8"), new RegExp(method + "\\s*\\("), "3D face API missing: " + method);
}
assert.match(app, /window\.CoraFace\.mount/, "app must mount the face after login");
assert.match(app, /window\.CoraFace\.setVoiceLevel/, "voice analyser must drive face animation");
assert.match(app, /window\.CoraFace\.destroy/, "face renderer must stop on logout");
assert.match(css, /\.cora-canvas/, "3D canvas responsive styles missing");
assert.match(eco, /iridiumEcosystem/, "ecosystem panel must remain available");
console.log("PASS: CORA 3D face wiring, speech API, responsive canvas and ecosystem integration.");
