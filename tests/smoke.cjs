const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..");
for (const file of ["index.html", "app.css", "app.js", "cora-face.js", "assets/iridium-avatar.jpg", "supabase/functions/iridium-core/index.ts", "supabase/functions/iridium-model-router/index.ts"]) {
  assert.ok(fs.existsSync(path.join(root, file)), "Missing required file: " + file);
}
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
for (const token of ['id="auth"', 'id="app"', 'id="login"', 'id="entityCgi"', 'id="composer"', 'id="settingsDrawer"', './app.css', './app.js', './cora-face.js']) {
  assert.ok(html.includes(token), "Missing HTML integration point: " + token);
}
const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
for (const token of ['"/functions/v1/iridium-core"', 'action: "chat"', 'conversation_list', 'conversation_history', 'conversation_create', 'SpeechRecognition']) {
  assert.ok(app.includes(token), "Missing application contract: " + token);
}
for (const file of ["app.js", "cora-face.js"]) {
  const result = spawnSync(process.execPath, ["--check", path.join(root, file)], { encoding: "utf8" });
  assert.equal(result.status, 0, file + " syntax check failed:\n" + result.stderr);
}
console.log("PASS: static files, HTML wiring, Supabase Core chat contract and JavaScript syntax.");
