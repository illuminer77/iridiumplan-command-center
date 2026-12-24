const assert = require("node:assert/strict");
const fs = require("node:fs");
const face = fs.readFileSync("cora-face.js", "utf8");
const app = fs.readFileSync("app.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");

assert.doesNotMatch(face, /getImageData|drawImage\\s*\\(|iridium-avatar\\.jpg/, "Cora must not be a bitmap-derived portrait.");
for (const part of ["scene(", "sdEllipsoid", "renderHead", "uBlink", "uMouth", "setSpeechProgress", "setVoiceLevel", "visibilitychange"]) {
  assert.ok(face.includes(part), "Missing volumetric face component/control: " + part);
}
assert.match(face, /getContext\\("webgl2"/, "The face must use a real WebGL2 renderer.");
assert.match(face, /canvas\\.dataset\\.renderer="webgl2-volumetric-face"/, "Renderer must identify itself as volumetric WebGL2.");
assert.match(face, /function setSpeechProgress[\\s\\S]*?mouth=viseme\\*0\\.52/, "Speech phonemes must drive mouth articulation.");
assert.match(app, /functions\\/v1\\/iridium-voice/, "Cora must call the deployed Soniox voice function.");
assert.match(app, /"Authorization":\\s*"Bearer "\\s*\\+\\s*session\\.access_token/, "Voice request must use the active owner session.");
assert.match(app, /createMediaElementSource\\(voiceAudio\\)/, "Mouth animation must be driven from the actual audio stream.");
assert.match(app, /getByteTimeDomainData/, "Voice animation must use actual audio amplitude.");
assert.match(app, /voiceAudio\\.play\\(\\)/, "Cora audio must be explicitly played.");
assert.match(app, /if \\(voiceEnabled\\) unlockVoice\\(\\)/, "Audio context must be unlocked in the send gesture.");
assert.doesNotMatch(app, /Math\\.random\\(\\)\\s*\\*\\s*0\\.48|SpeechSynthesisUtterance/, "Do not use fake mouth motion or browser TTS fallback.");
assert.doesNotMatch(html, /iridium-avatar\\.jpg|coraFallback/, "Static face image must be removed from the active interface.");
assert.match(app, /voiceGeneration\\+\\+/, "Stopping audio must invalidate stale requests.");
assert.match(app, /lastIndexOf\\(" ", end\\)/, "TTS chunks must preserve word boundaries.");
console.log("PASS: Cora WebGL2 volumetric face, live visemes and Soniox voice contracts.");
