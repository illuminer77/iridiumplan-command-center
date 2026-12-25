const assert = require("node:assert/strict");
const fs = require("node:fs");
const face = fs.readFileSync("cora-face.js", "utf8");
const app = fs.readFileSync("app.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");
const sIncludesOpaqueHead = source => /tuned\.opacity = isHead \? 1/.test(source) && /tuned\.transparent = !isHead/.test(source);

assert.ok(!face.includes("getImageData") && !face.includes("drawImage("), "Cora must not use a bitmap or Canvas2D portrait.");
for (const part of ["GLTFLoader", "KTX2Loader", "MeshoptDecoder", "buildEyes", "buildMouth", "mouthSeal", "createSurfaceParticles", "updateParticleRig", "THREE.Points", "mouthPress_L", "jawOpenInfluence", "mouthCloseInfluence", "jawOpen", "eyeBlink_L", "eyeBlink_R", "setSpeechProgress", "setVoiceLevel", "getDebugInfo"]) {
  assert.ok(face.includes(part), "Missing real 3D facial rig component/control: " + part);
}
assert.ok(face.includes('new URL("./assets/facecap.glb"'), "Cora must load the local FaceCap 3D model.");
assert.ok(face.includes("const isHead = node.name === \"mesh_2\";") && sIncludesOpaqueHead(face), "The real 3D head surface must remain opaque beneath the particle layer.");
assert.ok(face.includes('canvas.dataset.renderer = "threejs-facecap-particles"'), "Cora must identify the real Three.js morph-target renderer.");
assert.ok(html.includes('"three":"https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js"'), "Three.js must be pinned in the import map.");
assert.ok(fs.existsSync("assets/facecap.glb"), "The morph-target model must be bundled with the app.");
assert.ok(app.includes("/functions/v1/iridium-voice"), "Cora must call the deployed Soniox voice function.");
assert.ok(app.includes('"Authorization": "Bearer " + session.access_token'), "Voice request must use the active owner session.");
assert.ok(app.includes("createBufferSource()") && app.includes("decodeAudioData"), "Voice must play through an unlocked Web Audio buffer source.");
assert.ok(app.includes("getByteTimeDomainData"), "Mouth animation must use actual audio amplitude.");
assert.ok(app.includes("voiceAudio.start(0)"), "Cora audio buffer must be explicitly started.");
assert.ok(app.includes('!type.includes("audio") && !type.includes("octet-stream")'), "Accept the audio and octet-stream response types allowed by the Edge Function.");
assert.ok(app.includes("if (voiceEnabled) unlockVoice();"), "Audio context must be unlocked in the send gesture.");
assert.ok(!app.includes("SpeechSynthesisUtterance"), "Do not use browser TTS fallback.");
assert.ok(!html.includes("iridium-avatar.jpg") && !html.includes("coraFallback"), "Static portrait must be removed from the active interface.");
assert.ok(app.includes("voiceGeneration++"), "Stopping audio must invalidate stale requests.");
assert.ok(app.includes("function prefetchNextSpeech("), "The next speech chunk must be prefetched while current audio plays.");
assert.ok(app.includes("ready.buffer || await ready.promise"), "Playback must consume the prefetched decoded audio buffer.");
assert.ok(app.includes("voiceAbort = ready.aborter"), "Stop must cancel the active prefetched request.");
assert.ok(app.includes('new AudioContext({ latencyHint: "interactive" })'), "Audio context must request low-latency interactive playback.");
assert.ok(app.includes('lastIndexOf(" ", end)'), "TTS chunks must preserve word boundaries.");
assert.ok(app.includes("enqueueSpeech(state.answer)"), "Non-streaming chat responses must also speak.");
assert.ok(app.includes('window.CoraFace.setSpeechText("")'), "The mouth must return to neutral after playback.");
console.log("PASS: Cora opaque 3D head, FaceCap rig, Web Audio lip sync and Soniox voice contracts.");
