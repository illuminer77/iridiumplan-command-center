"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("index.html", "utf8");
const inline = [...html.matchAll(/<script>([\\s\\S]*?)<\\/script>/g)].map(m => m[1]).find(s => s.includes("window.supabase={"));
assert.ok(inline, "native Supabase auth client must exist");

const store = new Map();
const listeners = [];
let refreshCalls = 0;
let lockTail = Promise.resolve();
const sharedLocks = {
  request: async (_name, callback) => {
    const previous = lockTail;
    let release;
    lockTail = new Promise(resolve => { release = resolve; });
    await previous;
    try { return await callback(); } finally { release(); }
  }
};
const localStorage = {
  getItem: key => store.has(key) ? store.get(key) : null,
  setItem: (key, value) => { store.set(key, String(value)); for (const fn of listeners) fn({key}); },
  removeItem: key => { store.delete(key); for (const fn of listeners) fn({key}); }
};
const expired = Math.floor(Date.now() / 1000) - 5;
const initial = {
  access_token: "old-access", refresh_token: "single-use-refresh",
  expires_at: expired, user: { id: "owner" }
};
store.set("sb-qvxlodifxnxzapyzmijh-auth-token", JSON.stringify({currentSession: initial, expiresAt: expired}));

function makeTab() {
  const window = { addEventListener: (name, fn) => { if (name === "storage") listeners.push(fn); } };
  const context = {
    window, localStorage, navigator: { locks: sharedLocks },
    fetch: async () => {
      refreshCalls++;
      await new Promise(resolve => setTimeout(resolve, 20));
      return new Response(JSON.stringify({
        access_token: "new-access", refresh_token: "rotated-refresh",
        expires_in: 3600, user: { id: "owner" }
      }), {status: 200, headers: {"Content-Type":"application/json"}});
    },
    AbortSignal, Response, URL, JSON, Math, Date, Promise, Set, console,
    queueMicrotask, Error
  };
  vm.runInNewContext(inline, context);
  return context.window.supabase.createClient("https://example.supabase.co", "publishable").auth;
}

(async () => {
  const [a, b] = await Promise.all([makeTab().getSession(), makeTab().getSession()]);
  assert.equal(refreshCalls, 1, "two tabs must share one refresh-token rotation");
  assert.equal(a.data.session.access_token, "new-access");
  assert.equal(b.data.session.access_token, "new-access");
  const persisted = JSON.parse(store.get("sb-qvxlodifxnxzapyzmijh-auth-token")).currentSession;
  assert.equal(persisted.refresh_token, "rotated-refresh");
  console.log("PASS: cross-tab auth refresh is single-flight and both tabs adopt the rotated session");
})().catch(error => { console.error(error); process.exitCode = 1; });
