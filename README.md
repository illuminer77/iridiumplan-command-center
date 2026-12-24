# IRIDIUMPLAN — CORA Command Center

**We design eVeRyThInG.**  
Founder: Aydin Foroughi · Central intelligence: CORA · Core theme: 77

IRIDIUMPLAN is an evolving multi-agent AI workspace. The current application preserves the existing CORA face/chat experience and adds a secure ecosystem panel for projects, layered memory, provider/agent visibility, 77COIN accounting, and audit history.

## Architecture

- **Frontend:** static HTML/CSS/JavaScript, optimized for Chrome, Android phones, and tablets.
- **Authentication:** Supabase Auth; the browser uses only a publishable key.
- **Backend:** Supabase Edge Functions.
- **Database:** PostgreSQL with Row Level Security.
- **Secrets:** server-side Vault / Edge Function secret access only.
- **AI routing:** `iridium-model-router`, with provider-specific adapters.
- **CORA face:** live particle renderer with Gemini-assisted reference refinement.
- **Ecosystem API:** `supabase/functions/iridium-ecosystem/index.ts`.
- **Ecosystem UI:** `iridium-ecosystem.js`.

## Ecosystem features in this change

- Project registry with active, paused, completed, and archived states.
- Project-scoped memory with verification metadata.
- Agent-specific private or shared memory records.
- 77COIN / IRD77 ledger with atomic balance updates, idempotency keys, and a non-negative balance constraint.
- Owner-scoped audit events.
- Read-only visibility of configured agents and model providers; API secrets are never returned to the browser.

## Deployment sequence

This branch contains the source and additive database migration. Production deployment is intentionally separate from the code review.

1. Review and merge the pull request.
2. Apply `supabase/migrations/20261225000100_iridiumplan_complete_ecosystem.sql` to the linked Supabase project.
3. Deploy `supabase/functions/iridium-ecosystem/index.ts` as the `iridium-ecosystem` Edge Function with JWT verification enabled.
4. Verify the Edge Function has access to `SUPABASE_URL`, a publishable/anon key, and `SUPABASE_SERVICE_ROLE_KEY` through its server environment.
5. Verify the owner account can load the ecosystem panel and create a project, memory record, and idempotent IRD77 transaction.
6. Run the GitHub Actions checks and a real authenticated integration test.

Do not put service-role keys or provider API keys in this repository or frontend.

## Verification

- `node --check iridium-ecosystem.js`
- `node tests/ecosystem-static.cjs`
- `node tests/login-smoke.cjs`

The login smoke test intercepts Supabase and Gemini endpoints. It validates UI behavior under a controlled mock; it does **not** prove live Gemini generation, live provider credentials, or production Edge Function connectivity. Those require separate authenticated integration checks.

## Existing services

The linked Supabase project already contains the core, model-router, voice, and face-reference functions. Preserve their existing behavior when extending the system.
