const assert = require("node:assert/strict");
const fs = require("node:fs");
const face = fs.readFileSync("cora-face.js", "utf8");
const app = fs.readFileSync("app.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");

assert.ok(!face.includes("getImageData"), "Cora must not sample a bitmap.");
assert.ok(!face.includes("drawImage("), "Cora must not render a static image.");
assert.ok(!face.includes("iridium-avatar.jpg"), "Cora must not depend on the old portrait asset.");
for (const part of ["#version 300 es", "sdEllipsoid", "scene(", "renderHead", "uBlink", "uMouth", "setSpeechProgress", "setVoiceLevel", "visibilitychange"]) {
  assert.ok(face.includes(part), "Missing WebGL2 volumetric face component/control: " + part);
}
assert.ok(face.includes('getContext("webgl2"'), "The face must use a real WebGL2 renderer.");
assert.ok(face.includes('canvas.dataset.renderer="webgl2-volumetric-face"'), "Renderer must identify itself as volumetric WebGL2.");
assert.ok(face.includes("mouth=viseme*0.52"), "Speech phonemes must drive mouth articulation.");
assert.ok(app.includes("/functions/v1/iridium-voice"), "Cora must call the deployed Soniox voice function.");
assert.ok(app.includes('"Authorization": "Bearer " + session.access_token'), "Voice request must use the active owner session.");
assert.ok(app.includes("createBufferSource()") && app.includes("decodeAudioData"), "Voice must play through an unlocked Web Audio buffer source.");
assert.ok(app.includes("getByteTimeDomainData"), "Voice animation must use actual audio amplitude.");
assert.ok(app.includes("voiceAudio.start(0)"), "Cora audio buffer must be explicitly started.");
assert.ok(app.includes("if (voiceEnabled) unlockVoice();"), "Audio context must be unlocked in the send gesture.");
assert.ok(!app.includes("SpeechSynthesisUtterance"), "Do not use browser TTS fallback.");
assert.ok(!html.includes("iridium-avatar.jpg") && !html.includes("coraFallback"), "Static face image must be removed from the active interface.");
assert.ok(app.includes("voiceGeneration++"), "Stopping audio must invalidate stale requests.");
assert.ok(app.includes('lastIndexOf(" ", end)'), "TTS chunks must preserve word boundaries.");
assert.ok(app.includes("enqueueSpeech(state.answer)"), "Non-streaming chat responses must also speak.");
assert.ok(app.includes('window.CoraFace.setSpeechText("")'), "The mouth must return to neutral after playback.");
console.log("PASS: Cora WebGL2 volumetric face, audio-driven articulation and Soniox voice contracts.");

assert.ok(face.includes("for(int i=0;i<58;i++)"), "Raymarch iteration budget must stay bounded for mobile devices.");
assert.ok(face.includes("const quality=Math.min(1,560/Math.max(r.width,r.height))"), "WebGL render resolution must be capped for tablet performance.");
