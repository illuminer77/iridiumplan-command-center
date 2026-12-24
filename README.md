# IRIDIUMPLAN — Cora modular rebuild

A lightweight, static GitHub Pages implementation of the Cora-first IRIDIUMPLAN experience.

## Included in this release
- Native Supabase password sign-in using the repository's existing Supabase project and publishable key.
- Cora-centered interface with a source-sampled Canvas2D particle portrait based on `assets/iridium-avatar.jpg`.
- Responsive Persian RTL layout for desktop, tablets and phones.
- Existing `iridium-core` chat endpoint contract, including SSE token streaming and conversation history actions.
- Browser speech recognition and speech synthesis as lightweight voice fallbacks.
- Owner control drawer connected to the existing Core API: model providers, arbitrary custom-JSON provider templates, agents, pending approvals, shared memory, agent tasks and generic API connectors.
- Provider and connector credentials are sent to Core and stored server-side in Supabase Vault; they are not persisted in browser storage.
- Agent tasks require human approval before execution. Generic API connection tests require a separate confirmation.

## Runtime
No bundler or third-party runtime dependency is required. GitHub Pages serves `index.html`, `app.css`, `app.js` and `cora-face.js` directly.

## Local checks
```sh
node --check app.js
node --check cora-face.js
node tests/smoke.cjs
```

The smoke test is static and does not replace a real browser/device test or a live authenticated Supabase end-to-end test. Supabase Edge Function sources for Core and the model router are included under `supabase/functions/`.


## Ecosystem layer

The additive ecosystem migration and owner-only `iridium-ecosystem` Edge Function provide project registry, project and agent memory, owner audit history, and the IRD77/77COIN ledger. The ecosystem UI is loaded as a separate lightweight module. The migration must be reviewed and applied to Supabase before these features are available in the live backend. It is not applied automatically by GitHub Pages deployment.

Run `node --check iridium-ecosystem.js`, `node tests/ecosystem-static.cjs`, and `deno check --no-lock supabase/functions/iridium-core/index.ts supabase/functions/iridium-model-router/index.ts supabase/functions/iridium-ecosystem/index.ts`.
