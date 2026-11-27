# CLAUDE.md

Guidance for AI assistants working in this repo. The full specification is in
[docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) — read it before changing anything.
Choices made where the spec is silent are in [docs/DECISIONS.md](docs/DECISIONS.md).

## How we work

- Build in the order of **Build phases** in the requirements. Finish one phase, give the
  owner a how-to-test checklist, and stop for approval. Never start later-phase work early.
- **Decisions already made** in the requirements are fixed. If one becomes unworkable, stop
  and explain; the owner decides.
- Where the spec is silent, pick the simplest option and add one line to `docs/DECISIONS.md`.
- Check current docs for every library before using it. Do not rely on memory for APIs.
  SvelteKit 3 differs from 2 (config lives in `vite.config.ts`, `#lib` replaces `$lib`,
  `$app/env` replaces `$app/environment`, `$app/stores` is gone).
- At the end of a phase: update README and CHANGELOG, list built vs deferred, give a test
  checklist.

## Code conventions

- The owner knows plain JavaScript and SQL and is new to frameworks and TypeScript.
  Prefer explicit, boring code over clever abstractions.
- Every file starts with a two-line header comment saying what it is for.
- Comment _why_, not _what_.
- When a framework concept first appears, explain it in two or three sentences in the reply.
- Few dependencies. Justify each new one in `docs/DECISIONS.md`.
- Business logic lives in plain modules under `src/lib/server/`. Pages and form actions only
  call them.
- Every query goes through the shared access helper (from Phase 1).
- IDs are random UUIDs (`newId()`), never auto-increment. Timestamps are UTC ISO strings;
  service/expense dates are plain `YYYY-MM-DD` strings.
- Meter values are stored in the unit the user chose and never converted in storage.
- Configuration comes only from environment variables, read in `src/lib/server/config.ts`.
- All due-date decisions go through `src/lib/due.ts` (pure). Never store "last done"; it is
  derived from the baseline, service history and skips.
- Never log passwords, tokens or webhook URLs.
- Imports use the `#lib/...` alias with the file extension, e.g. `#lib/server/db/index.ts`.

## Commands

- `npm run dev` — dev server on http://localhost:5173
- `npm test` — unit tests (Vitest)
- `npm run test:e2e` — browser tests (Playwright; set `CHROMIUM_PATH=/usr/bin/chromium` locally)
- `npm run check` — type-check
- `npm run lint` — Prettier + ESLint
- `npm run db:generate` — create a migration after editing `src/lib/server/db/schema.ts`
- `docker compose up --build` — run the production image locally
