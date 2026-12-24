# IRIDIUMPLAN V2 — clean rebuild
A new modular application implementation. The previous release and history remain untouched on main until the replacement is tested and approved.

## Stack
Vite + strict TypeScript; Supabase Auth/Postgres/RLS; authenticated Edge Functions; lightweight canvas particle renderer; progressive browser speech input.

## Local setup
1. Copy .env.example to .env.local.
2. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.
3. Run npm install, npm test, npm run build.
4. Apply the additive migration in supabase/migrations.
5. Deploy iridium-v2-core with JWT verification enabled. Set IRIDIUM_DEFAULT_API_KEY, IRIDIUM_DEFAULT_ENDPOINT and IRIDIUM_DEFAULT_MODEL as server-side secrets.

## Security
Never expose service-role or provider credentials to the browser. RLS scopes every user-owned table. The Edge Function verifies the caller JWT and independently scopes data to the authenticated owner. Production database and secrets are not changed by this branch.

## Honest implementation boundary
This first rebuild slice establishes the new app shell, authentication, projects, agents, scoped memory, audit UI, server-side model call and lightweight face renderer. Streaming, multi-provider failover, TTS, full approval execution adapters, IRD77 ledger and advanced agent delegation remain future modules and are not claimed complete.