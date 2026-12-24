const fs = require("node:fs");
const assert = require("node:assert/strict");
const html = fs.readFileSync("index.html", "utf8");
const ui = fs.readFileSync("iridium-ecosystem.js", "utf8");
const api = fs.readFileSync("supabase/functions/iridium-ecosystem/index.ts", "utf8");
const router = fs.readFileSync("supabase/functions/iridium-model-router/index.ts", "utf8");
const core = fs.readFileSync("supabase/functions/iridium-core/index.ts", "utf8");
const sql = fs.readFileSync("supabase/migrations/20261225000100_iridiumplan_complete_ecosystem.sql", "utf8");
assert.match(html, /iridium-ecosystem\.js/);
for (const feature of ["project_create", "project_update", "project_memory_create", "agent_memory_create", "ird77_adjust", "audit_list"]) {
  assert.ok(ui.includes(feature) || api.includes(feature), "missing feature: " + feature);
  assert.ok(api.includes(feature), "backend action missing: " + feature);
}
for (const table of ["iridium_projects", "iridium_agent_memory", "iridium_project_memory", "ird77_accounts", "ird77_transactions", "iridium_system_audit_events"]) {
  assert.ok(sql.includes("create table if not exists public." + table), "missing table: " + table);
  assert.ok(sql.includes("alter table public." + table + " enable row level security"), "RLS missing: " + table);
}
assert.match(api, /auth\.getUser\(token\)/);
assert.match(api, /account_role !== "owner"/);
assert.match(api, /serviceKey/);
assert.doesNotMatch(ui, /SUPABASE_SERVICE_ROLE_KEY|service_role/i);
assert.match(ui, /data-set-active-project/);
assert.doesNotMatch(api, /custom_headers:/);
assert.match(sql, /unique\(owner_id, idempotency_key\)/);
assert.match(sql, /INSUFFICIENT_IRD77_BALANCE/);
assert.match(router, /iridium_agent_memory/);
assert.match(router, /iridium_project_memory/);
assert.match(router, /owner_id", authData.user.id/);
assert.match(api, /agent_id: agentId/);
assert.match(router, /\.eq\("owner_id", authData\.user\.id\).*\.eq\("project_id", projectId\)/s);
console.log("IRIDIUMPLAN ecosystem static checks passed.");
