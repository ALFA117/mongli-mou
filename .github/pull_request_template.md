## What and why

<!-- What does this change and which problem does it solve? Link the issue: Closes #… -->

## How it was tested

- [ ] `pnpm exec next typegen && pnpm exec tsc --noEmit -p .`
- [ ] `pnpm exec eslint .`
- [ ] `pnpm exec tsx --test tests/*.test.ts`
- [ ] `node scripts/test-db.mjs` (if the SQL migration or the data model changed)
- [ ] `pnpm build`
- [ ] Checked on a 380 px wide screen and on desktop (if the UI changed); screenshots below

## Checklist

- [ ] Anything simulated is labelled as simulated in the UI and in the API response
- [ ] API errors keep the `{ "error": { "code", "message" } }` shape; `public/openapi.json` regenerated if endpoints changed
- [ ] No secrets, real personal data or `.env` files in the diff
- [ ] Docs updated (README, docs/ARCHITECTURE.md, .env.example) if behavior or configuration changed

## Screenshots

<!-- Mobile and desktop, if the UI changed. -->
