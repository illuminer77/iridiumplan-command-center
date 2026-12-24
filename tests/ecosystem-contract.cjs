const fs = require("node:fs");
const assert = require("node:assert/strict");

const api = fs.readFileSync("supabase/functions/iridium-ecosystem/index.ts", "utf8");
const router = fs.readFileSync("supabase/functions/iridium-model-router/index.ts", "utf8");
const sql = fs.readFileSync("supabase/migrations/20261225000100_iridiumplan_complete_ecosystem.sql", "utf8");
const ui = fs.readFileSync("iridium-ecosystem.js", "utf8");

function requireMatch(source, pattern, message) {
  assert.match(source, pattern, message);
}

requireMatch(api, /auth\.getUser\(token\)/, "Ecosystem API must validate the bearer token.");
requireMatch(api, /profile\?\.account_role !== "owner"/, "Ecosystem API must enforce owner role.");
requireMatch(api, /profile\.is_active !== true/, "Inactive owner profiles must be rejected.");
assert.ok(api.indexOf('profile?.account_role !== "owner"') < api.indexOf('const action = clean(body.action'), "Owner check must happen before action dispatch.");

assert.doesNotMatch(ui, /SUPABASE_SERVICE_ROLE_KEY|service_role/i, "Service-role credentials must never reach the browser.");
requireMatch(api, /if \(agentId\) \{[\s\S]*?\.eq\("id", agentId\)[\s\S]*?agent\.data\.agent_code !== agentCode/, "Agent-linked memory must validate the selected agent ID and code.");

requireMatch(router, /\.eq\("owner_id", authData\.user\.id\)\.eq\("agent_code", agentCode\)\.eq\("visibility", "private"/, "Private agent memory must be limited to the active agent and owner.");
requireMatch(router, /\.eq\("owner_id", authData\.user\.id\)\.eq\("visibility", "shared"/, "Shared agent memory must be available across agents only within the same owner.");
requireMatch(router, /\.eq\("owner_id", authData\.user\.id\)\.eq\("project_id", projectId\)/, "Project memory must be scoped to both owner and project.");

requireMatch(sql, /select \* into v_account from public\.ird77_accounts where owner_id=p_owner_id for update;/i, "IRD77 balance updates must lock the account row.");
requireMatch(sql, /unique\(owner_id, idempotency_key\)/i, "IRD77 transactions must enforce per-owner idempotency.");
requireMatch(sql, /balance bigint not null default 0 check \(balance >= 0\)/i, "IRD77 account balance must never become negative.");
requireMatch(sql, /revoke all on function public\.iridium_ird77_apply_transaction[\s\S]*?from public, anon, authenticated;/i, "IRD77 RPC must be revoked from public and authenticated roles.");
requireMatch(sql, /grant execute on function public\.iridium_ird77_apply_transaction[\s\S]*?to service_role;/i, "Only the service role may execute the IRD77 RPC.");

requireMatch(ui, /form\.dataset\.idempotencyKey=form\.dataset\.idempotencyKey\|\|\("ui-"\+crypto\.randomUUID\(\)\)/, "The UI must retain an idempotency key while retrying a transaction.");
requireMatch(ui, /idempotency_key:form\.dataset\.idempotencyKey/, "The stable idempotency key must be sent to the backend.");
requireMatch(ui, /form\.reset\(\);delete form\.dataset\.idempotencyKey;await refresh\(\)/, "The idempotency key must be cleared only after a successful API response.");

console.log("IRIDIUMPLAN ecosystem contract tests passed.");
