const assert = require("node:assert/strict");
const fs = require("node:fs");
const face = fs.readFileSync("cora-face.js", "utf8");
const app = fs.readFileSync("app.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");

assert.doesNotMatch(face, /getImageData|drawImage\s*\(|iridium-avatar\.jpg/, "Cora must not be a bitmap-derived particle portrait.");
for (const part of ["drawEye", "drawNose", "drawMouth", "drawHair", "setSpeechProgress", "setVoiceLevel", "visibilitychange"]) {
  assert.ok(face.includes(part), "Missing live facial rig component: " + part);
}
assert.match(face, /canvas\.dataset\.renderer\s*=\s*"procedural-face-rig"/, "Renderer must identify itself as procedural.");
assert.match(face, /function setSpeechProgress[\s\S]*?viseme=/, "Speech progress must drive mouth visemes.");
assert.match(app, /functions\/v1\/iridium-voice/, "Cora must call the deployed Soniox voice function.");
assert.match(app, /"Authorization":\s*"Bearer "\s*\+\s*session\.access_token/, "Voice request must use the active owner session.");
assert.match(app, /createMediaElementSource\(voiceAudio\)/, "Mouth animation must be driven from the actual audio stream.");
assert.match(app, /getByteTimeDomainData/, "Voice animation must use actual audio amplitude.");
assert.match(app, /voiceAudio\.play\(\)/, "Cora audio must be explicitly played.");
assert.match(app, /if \(voiceEnabled\) unlockVoice\(\)/, "Audio context must be unlocked in the user send gesture.");
assert.doesNotMatch(app, /Math\.random\(\)\s*\*\s*0\.48|SpeechSynthesisUtterance/, "Do not use random fake mouth motion or silent browser TTS fallback.");
assert.doesNotMatch(html, /iridium-avatar\.jpg|coraFallback/, "Static face image must be removed from the active interface.");
assert.match(face, /voiceSmooth \+= \(voice-voiceSmooth\)/, "Mouth movement must smooth actual audio amplitude.");
assert.match(app, /voiceGeneration\+\+/, "Stopping audio must invalidate stale in-flight requests.");
assert.match(app, /lastIndexOf\(" ", end\)/, "TTS chunks must preserve Persian word boundaries.");
console.log("PASS: Cora procedural face, real Soniox audio wiring and mouth-sync contracts.");
