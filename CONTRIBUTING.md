# Contributing to Mongli.mou

Thanks for your interest. Mongli.mou is a testnet beta: issues, test cases and small, focused pull requests are the most useful contributions right now.

By participating you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md). **Do not report security problems in public issues**: see [SECURITY.md](SECURITY.md).

## Just want to try it?

No clone and no account needed: follow the six curl steps at [mongli-mou.vercel.app/en#quickstart](https://mongli-mou.vercel.app/en#quickstart) (testnet only), then tell us how it went with the [quickstart feedback form](https://github.com/ALFA117/mongli-mou/issues/new?template=quickstart_feedback.yml).

## Getting started

Requirements: Node.js 22 or newer and pnpm 12. On Node 22 and 24, `corepack enable` picks the exact pnpm version from `package.json`; Node 25 and newer no longer bundle Corepack, so use `npm install -g pnpm@12` there.

```bash
pnpm install
pnpm dev            # http://localhost:3000
```

No environment variables are needed for local work. See [.env.example](.env.example) for the ones production uses. Never commit `.env.local` or any real secret.

## Before you open a pull request

Run the same checks as CI:

```bash
pnpm exec next typegen && pnpm exec tsc --noEmit -p .
pnpm exec eslint .
pnpm exec tsx --test tests/*.test.ts
node scripts/test-db.mjs
pnpm build
```

All five must pass. Never delete a test to make a check pass; fix the code or update the test with a reason in the pull request.

## Ground rules

- **Read the Next.js docs that ship with the installed version** (`node_modules/next/dist/docs/`). This project uses Next.js 16.5 with Cache Components, and several APIs differ from older versions (see [AGENTS.md](AGENTS.md)).
- **Keep it honest.** Anything simulated must say so in the UI and in the API response (for example `simulated: true`). Do not present testnet or sample data as real.
- **Keep the reviewer quickstart working.** `/en#quickstart` (`src/app/[lang]/en/quickstart.ts`) is a copy-and-paste curl walkthrough of the live API. If you change a request field, header, cap or response field it uses, update it in the same pull request.
- **API conventions.** Route handlers live in `src/app/api/v1/` and use `handle()` from `src/lib/server/http.ts`. Errors always have the shape `{ "error": { "code", "message" } }`. Add tests in `tests/` for new validators or endpoints, and update `public/openapi.json` with `pnpm exec tsx src/components/devdocs/generate-openapi.ts`.
- **Database changes** go in a new file under `supabase/migrations/` (never edit an applied migration) with tests in `scripts/test-db.mjs`.
- **Both languages, same content.** English is the default (no prefix) and Spanish lives under `/es`. Every page is in `src/app/[lang]/`; write copy as `{ en, es }` and build internal links with `ruta()` / `useRuta()` from `src/lib/i18n.ts`. Nothing may disappear when the language changes. See [docs/GUIA-UI.md](docs/GUIA-UI.md).
- **UI conventions** ([docs/GUIA-UI.md](docs/GUIA-UI.md)): mobile first (no horizontal scroll at 380 px, text at least 12 px, touch targets at least 44 px), banana is the only accent colour, green is reserved for success, and the mascot never appears next to amounts, keys or security content.
- **No secrets in code, tests or fixtures.** Stellar secret seeds (`S…`), API keys and webhook secrets belong in environment variables only.
- **Dependencies:** add new packages only when needed and explain why in the pull request.

## Pull requests

- One topic per pull request, with a clear description of what changed and how you tested it.
- Link the issue it closes, if any.
- Screenshots (mobile and desktop) for visible UI changes.
- The site is in English (default) and Spanish; internal docs are mostly in Spanish; code identifiers are in English. Either language is fine in issues and pull requests.

## Contact

Questions or ideas: Telegram [@alfa_edg](https://t.me/alfa_edg) · [@Onii_Diego](https://t.me/Onii_Diego). Security problems go through [SECURITY.md](SECURITY.md), not Telegram.

## License

By contributing, you agree that your contributions are licensed under the [Apache License 2.0](LICENSE), the license of this project.
