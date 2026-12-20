# Colina

Corporate website + admin panel monorepo.

- `apps/web` — public marketing site (Next.js App Router, bilingual ar/en via next-intl).
- `apps/admin` — internal admin dashboard, separate app / subdomain in production, `noindex` on every route. English-only for now (see Notes).
- `packages/db` — shared Prisma schema + client, PostgreSQL.
- `packages/ui` — shared presentational components (Button, Card, Container).

See `plan.md` for the full phased build plan and `agent.md` for implementation rules.

## Workspace manager: npm workspaces

Phase 1 uses **npm workspaces** (`apps/*`, `packages/*`):

- Available out of the box with Node/npm — no extra tooling install (pnpm was not installed in this environment).
- Sufficient for 2 apps + 1 shared package at this stage.
- Works with Vercel (see hosting notes in `plan.md`) with zero extra config.
- Lower onboarding friction for future maintainers.

If install times / disk usage become an issue later, migrating to pnpm workspaces is straightforward (same layout, add `pnpm-workspace.yaml`).

## Prerequisites

- Node.js 24 (Active LTS, see `.nvmrc`; `next@16.3.8` requires Node `>=20.9.0`)
- npm 11+ (ships with Node 24)

If you use nvm: `nvm use` (installs/uses Node 24 automatically).

### System libraries for E2E browsers (Playwright)

The `test:e2e` suite drives a real Chromium. On minimal Linux bases
(Ubuntu container/CI images especially), Chromium needs OS libraries
that Node alone doesn't provide (`libnspr4`, `libnss3`, `libasound2`,
…). Without them the browser process exits immediately (code 127) and
every spec fails — with no hint that a system package is the cause.

Standard fix (needs root, e.g. in CI setup or a Dockerfile):

```bash
npx playwright install --with-deps chromium
```

That single command installs both the browser and its system
dependencies. Verifying it worked: `npx playwright install --dry-run`
or simply running `npm run test:e2e`.

## Install

```bash
cp .env.example .env      # then edit DATABASE_URL (see below)
npm install
```

`DATABASE_URL` must be resolvable **before** `npm install`: the root
`postinstall` hook runs `prisma generate`, which needs it. `prisma.config.ts`
loads the repo-root `.env` (and `packages/db/.env`) itself, so copying
`.env.example` to `.env` and editing it is enough — no `export` needed.
Prisma 7 stopped auto-loading `.env` once a config file is present, which is
why this is stated rather than assumed; without a value the install fails
loudly instead of leaving a broken generated client.

## Run locally

Run each app in its own terminal (different ports so both run at once).
**Local port convention: web on :3000, admin on :3001** — these are the
defaults both `dev` scripts bind with no arguments, and they must match
`NEXT_PUBLIC_WEB_URL` / `NEXTAUTH_URL` (see `.env.example`), because
those values are inlined at build time and are what public POSTs are
checked against.

```bash
# Public site → http://localhost:3000/ar (Arabic, default) or /en (English)
npm run dev:web
# or: npm run dev --workspace=@colina/web

# Admin panel (English-only) → http://localhost:3001
npm run dev:admin
# or: npm run dev --workspace=@colina/admin
```

## Cross-app revalidation (admin → web)

`apps/admin` and `apps/web` are separate deployments with separate ISR
caches, so the admin's local `revalidatePath` cannot purge the public site.
After a committed content mutation the admin also POSTs the affected public
paths to `apps/web`'s `POST /api/revalidate`. Configure these server-only
variables in production:

```text
# Both projects (same 24+ character random value, never NEXT_PUBLIC_*):
REVALIDATE_SECRET=...
# apps/admin only: public web origin, no path suffix
# Production example: https://www.example.com
WEB_REVALIDATE_URL=https://www.example.com
```

On `apps/web`, unset/short `REVALIDATE_SECRET` disables the endpoint (404);
the route validates the header in constant time, accepts at most 50 allowlisted
public paths in an 8 KB JSON body, and answers `Cache-Control: no-store`.
On `apps/admin`, missing `WEB_REVALIDATE_URL` or `REVALIDATE_SECRET` is a
no-op with one warning per process; the remote POST has a 3-second timeout and
failures never fail the admin mutation. Locally both can stay
`WEB_REVALIDATE_URL=http://localhost:3000` in the admin env (and the same
secret in both envs). The e2e dev servers do not need them because dev pages
re-render on request; production deploys do.

## Database (`packages/db`)

```bash
cp .env.example .env   # set DATABASE_URL (never commit .env)
cd packages/db
npx prisma migrate dev # apply migrations (runs the seed afterwards)
npx prisma db seed     # re-run seed any time (idempotent upserts)
```

See `packages/db/README.md` for details.

## Build / lint / format

```bash
# Build both apps
npm run build
# Or individually:
npm run build:web
npm run build:admin

# Lint both apps (ESLint 9 flat config, `eslint .` per app — `next lint` was removed in Next 16)
npm run lint

# Prettier
npm run format
npm run format:check
```

## Testing

```bash
npm test              # unit tests (vitest, all workspaces)
npm run test:e2e      # Playwright suite in ./e2e
```

Unit tests live next to the code (`lib/*.test.ts`, pure logic only —
no DB, no network).

### Running e2e safely

E2E only ever runs against the throwaway database
`127.0.0.1:5433/colina_test`; the real database (`localhost:5432/colina`)
is never used.

```bash
# 1. Postgres up, migrated + seeded (see Database above)
# 2. Start both test servers with the validated test database:
scripts/e2e-servers.sh start

# 3. Run the suite with the same test database exported:
source ~/.colina/dburl.sh
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD='<seed password>' \
  npm run test:e2e

# Inspect or stop the servers the script started:
scripts/e2e-servers.sh status
scripts/e2e-servers.sh stop
```

`start` refuses unless both `DATABASE_URL` and `DIRECT_URL` name
`127.0.0.1:5433/colina_test` (or the same host spelled `localhost`),
refuses busy ports, starts web on :3000 and admin on :3001 with
`E2E_EXPOSE_DB=1`, then verifies both `x-e2e-db` response headers. `status`
prints those headers and fails unless both prove the test database.

Before every run — including a single-spec run — Playwright checks the
runner's `DATABASE_URL` and both `x-e2e-db` headers. If anything is not the
test database it aborts with `E2E SAFETY CHECK FAILED` **before any test
body executes**. A dev server started by hand (`npm run dev:web` /
`dev:admin`) does not set `E2E_EXPOSE_DB`, so it is refused even if it
happens to point at the test database; restart it with
`scripts/e2e-servers.sh start`.

Ports are overridable via `WEB_URL` / `ADMIN_URL` if you serve the apps
elsewhere — but if you move apps/web off :3000, change
`NEXT_PUBLIC_WEB_URL` to match and rebuild, or every public form POST
fails its same-origin check.

(Note: no CI config exists yet — wiring these scripts into CI belongs to
a future phase at the earliest.)

## Monitoring

Both apps expose an unauthenticated liveness endpoint:

```text
https://<site-domain>/api/health        # apps/web
https://<admin-domain>/api/health       # apps/admin
```

It runs `SELECT 1` through Prisma with a 3-second timeout and answers
`200 {"status":"ok"}` or `503 {"status":"error"}`. The body never contains a
version, host, environment, stack or database error. Responses are
`Cache-Control: no-store` and `X-Robots-Tag: noindex, nofollow`, and the
routes are outside page-view tracking and the security-event rate limiter.

Point a free uptime monitor at both URLs — UptimeRobot, Better Stack or any
equivalent — with a **5-minute** interval and an **email alert** to the
person on call. A `503` means the app is up but the database is unreachable,
so it should page exactly like a connection failure. Locally the same paths
are `http://localhost:3000/api/health` and
`http://localhost:3001/api/health`.

### Lead notification email

New contact messages and maintenance requests already send a best-effort
notification through SMTP. It runs **after** the lead row is saved; if SMTP
is unconfigured or sending fails, the failure is logged and the visitor's
submission still succeeds. The message includes the lead's name, email,
phone and message so the sales inbox can reply directly.

Configure these server-only variables (never prefix them with
`NEXT_PUBLIC_`):

```text
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=user@example.com
SMTP_PASSWORD=change-me
CONTACT_NOTIFY_TO=sales@example.com
```

If `SMTP_HOST` or `CONTACT_NOTIFY_TO` is missing, the notification is
silently skipped. Port `465` uses implicit TLS; any other port uses STARTTLS
when the server offers it.

### Server errors

Unhandled server errors from both apps are captured by Next's
`instrumentation.ts` `onRequestError` hook into the shared `ErrorLog` table —
no Sentry or other monitoring SDK is involved. Only the path, a redacted and
truncated message, the first eight stack lines, a fingerprint and timestamps
are stored; headers, cookies, bodies, query strings, IPs and user input are
never written. Repeats increment `count` instead of adding rows, and
resolved rows older than 30 days or unresolved rows unseen for 90 days are
pruned opportunistically.

SUPER_ADMINs read them in the admin panel under **Errors**
(`/en/errors` or `/ar/errors`): filter unresolved/all and by source, then
mark resolved, reopen, delete one, or clear every resolved entry. Each action
is recorded in the audit log. The dashboard also shows a small **Unresolved
errors (24h)** card that links to the page. Editors do not see the page, the
sidebar entry or the card.

## Structure

```
colina/
  apps/
    web/                 # Public site (ar at /ar, en at /en)
      app/
        layout.tsx       # minimal root (locale shell lives in [locale]/)
        [locale]/
          layout.tsx     # <html lang dir>, fonts, header/footer, metadata
          page.tsx       # placeholder home (translated)
      components/        # site-header, site-footer, language-switcher
      i18n/              # routing, request, navigation, global (types)
      messages/          # ar.json, en.json
      proxy.ts           # next-intl locale middleware (Next 16 name)
      next.config.mjs    # + next-intl plugin
      tailwind.config.ts # brand scale + font tokens, scans packages/ui
      postcss.config.mjs
      tsconfig.json
      eslint.config.mjs  # flat config: next/core-web-vitals + next/typescript + prettier
    admin/               # Admin panel (English-only, port 3001, noindex)
      app/
        layout.tsx       # includes robots noindex + admin shell
        page.tsx
        globals.css
      components/        # header, footer (app-specific)
      next.config.mjs
      tailwind.config.ts # same brand extension as web (see note there)
      postcss.config.mjs
      tsconfig.json
      eslint.config.mjs
  packages/
    db/                  # Prisma schema + client + seed
      index.ts
    ui/                  # Button, Card, Container (Tailwind only)
      src/
  eslint.config.mjs      # Root flat config (ignores only; per-app configs are authoritative)
  .prettierrc.json       # Shared Prettier
  .env.example           # Placeholder env vars (no real values)
  SECURITY.md            # Accepted audit exceptions log (re-audit in Phase 13)
  agent.md
  plan.md
```

## Notes

- Admin is English-only for now (assumption — confirm whether Colina staff
  want a bilingual admin later; the `brand` theme + `font-arabic` token are
  already in place for it).
- i18n (web): `next-intl@4.14.2`, locales `ar` (default) + `en`, always-prefixed
  URLs (`/ar`, `/en`; `/` redirects to `/ar`). Static rendering via
  `setRequestLocale` (`next/root-params` doesn't compile under Turbopack 16.3.x
  from `i18n/request.ts` — revisit later).
- Typography: IBM Plex Sans Arabic + IBM Plex Sans via `next/font`
  (see summary for rationale). Palette: custom `brand` teal-green scale +
  built-in `stone` neutrals — starting point, not final branding.
- Stack: `next@16.3.8` + `react@19.2.8` / `react-dom@19.2.8`, `eslint@9.39.5`
  (flat config), `eslint-config-next@16.3.8`, `typescript@5.9.3`, Tailwind 3.4.18.
  `npm audit`: see SECURITY.md for the accepted findings (all transitive
  dev-tooling advisories; the critical `next/og` advisory was cleared by the
  16.3.8 patch).
- Env vars in `.env.example` are placeholders only.
