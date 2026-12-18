# Agent instructions: portfolio-back

REST API for the portfolio: projects, work experience, education, the résumé link, and R2
upload/download URLs. This is its own Git repo (`neecatt/portfolio_back`). When it's checked
out inside `../portfolio`, the root AGENTS.md there explains the Docker stack and how the
frontend uses this API.

## Stack

NestJS 9, TypeScript (non-strict config), Prisma 6 with PostgreSQL, class-validator
DTOs, AWS SDK v2 pointed at Cloudflare R2, Jest + Supertest. Runs on Node 20.

## Paths

- `src/main.ts`: bootstrap; listens on `PORT` (default 3000). `src/app.setup.ts`:
  `configureApp()` sets trust proxy, CORS and the global `ValidationPipe`
  (`whitelist: true`). The e2e tests call it too, so the tests see the same setup.
- `src/<feature>/`: `projects`, `experience`, `education`, `resume`, `s3`. Each has a module,
  controller, service and `dto/`.
- `src/prisma/`: `PrismaService` and its module.
- `prisma/schema.prisma`: data model. `prisma/migrations/`: SQL migrations.
  `prisma/demo-data.sql`: idempotent demo content.
- `test/`: e2e tests (`jest-e2e.json`). Unit tests are `*.spec.ts` next to the code in `src/`.

## Commands

| Task             | Command                                   |
| ---------------- | ----------------------------------------- |
| Install          | `npm install --legacy-peer-deps`          |
| Generate client  | `npx prisma generate`                     |
| Dev server       | `npm run start:dev` (http://localhost:3000) |
| Lint             | `npm run lint` (note: runs with `--fix`)  |
| Type check       | `npx tsc --noEmit`                        |
| Unit tests       | `npm test`                                |
| E2E tests        | `npm run test:e2e`                        |
| Build            | `npm run build`                           |
| Format a file    | `npx prettier --write <file>`             |

- `npm run lint` rewrites files. Check the diff afterwards and keep only fixes in files
  you touched.
- Don't run `npm run format`: it reformats every file in `src/` and `test/`.
- If the API or the Docker stack is already running, use it. Don't start another
  instance on a different port.
- Use npm. `package-lock.json` is what Docker and Vercel install from; don't regenerate
  `bun.lockb`.

## Environment

`DATABASE_URL`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `AWS_ENDPOINT` (the R2
endpoint) and `PORT`. The bucket name `nijat-resume` is hard-coded in `s3.service.ts`.

Admin sign-in (see `src/auth/`): `ADMIN_SESSION_SECRET` (32+ characters),
`WEBAUTHN_RP_ID` (the site's domain), `WEBAUTHN_ORIGINS` (comma-separated origins),
optional `WEBAUTHN_RP_NAME`, and `ADMIN_SETUP_TOKEN` (24+ characters; set it only to
enrol or recover a passkey, then remove it). Without the first three, every guarded
route answers 503: it fails closed.

`TRUST_PROXY_HOPS`: how many reverse proxies sit in front of the API (1 on Railway,
empty locally). The sign-in rate limit keys on the client IP, so without it every
request behind a proxy shares one limit.

Never commit, print, overwrite or delete `.env`. Add new variables to `.env.example`
with placeholder values.

## Database

- Schema changes ship as migrations in `prisma/migrations/`, applied with
  `prisma migrate deploy`. `20261218000000_baseline_existing_schema` caught the history
  up with tables that earlier `db push` runs created; it is idempotent and drops nothing.
  Write new migrations the same way: additive, and safe to run on a database that may
  already have the change.
- The database still holds a few objects the schema doesn't know about (the legacy
  `File` table, `Experience.header`, and leftovers of the reverted July 2026 showcase
  migration such as `Projects.slug` and the `Profile`/`ProjectMedia` tables). Leave them
  alone unless asked; `migrate diff` will list them.
- A database where the July migration failed has a failed row in `_prisma_migrations`,
  and `migrate deploy` stops with P3009. Clear it with
  `npx prisma migrate resolve --rolled-back 20260722000000_showcase_upgrade`. Only that
  bookkeeping row changes.
- Apply to the local Docker database from the host:
  `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/portfolio npx prisma migrate deploy`.
  The backend container doesn't migrate on start, on purpose: Railway builds the same
  Dockerfile.
- Don't run `prisma migrate dev`, `migrate reset` or `db push` against any database
  other than a throwaway local one without asking first. Production migrations are run
  by the owner; ask how to apply schema changes before you make them.
- Run `npx prisma generate` after every schema change.
- Use Prisma queries; never build SQL from strings. Watch for N+1 queries with
  relations (`Projects` ↔ `TechStack`) and use `include`/`select`.
- Keep `demo-data.sql` idempotent and in step with the schema.

## API conventions

- Every body uses a class-validator DTO; update DTOs are `PartialType` of the create
  DTO. Parse ids with `ParseIntPipe`.
- Throw Nest HTTP exceptions (`NotFoundException`, `BadRequestException`, …) with a
  clear message. Never return stack traces or Prisma error details.
- The frontend copies these shapes by hand in `portfolio-front/src/types/`. When a
  DTO or response changes, say so and update the frontend too. Keep changes backward
  compatible, because the two apps deploy separately.
- Match the existing style: single quotes, trailing commas (`.prettierrc`), one module
  per feature, logic in services and not in controllers.

## Admin authentication

- The admin signs in with passkeys (WebAuthn, `@simplewebauthn/server` 13, which
  supports Node 20). `AuthService` keeps one-time challenges in `AdminChallenge` and
  credentials in `AdminPasskey`; a successful ceremony returns a signed session token
  (`SessionService`, HMAC-SHA256, 12 hours).
- Every create, update and delete route, and `/s3/presigned-url`, has
  `@UseGuards(AdminGuard)`. The guard needs a valid bearer token whose passkey still
  exists, so removing a passkey ends its sessions. Put the guard on every new write route.
- Public reads (`GET` lists and items, `/s3/download-url`, `/auth/status`) stay open.
  `/s3/download-url` only signs a file that a `Resume` row links to.
- The four `/auth/register/*` and `/auth/login/*` routes have `AuthRateLimitGuard`
  (20 requests a minute per IP, in memory). Registering while signed in checks the
  session the same way the guard does, so a revoked passkey's token can't add a key.
- Open challenges are capped at 200; the oldest are dropped first, so a flood can't
  lock the owner out.

## Known security gaps

These already exist. Don't extend them, and fix them only when asked:
- CORS allows every origin (`origin: '*'`). Sessions are bearer tokens, not cookies, so
  this doesn't expose them, but the API is callable from any site.
- Unknown body fields are stripped (`whitelist`), not rejected (no
  `forbidNonWhitelisted`).
- No security headers (CSP, HSTS and so on) are set.
- `/s3/presigned-url` (admin only) signs any filename and content type, with no size limit.
When a task touches these areas, point out the gap instead of silently copying the pattern.

## Code

- The tsconfig is loose (`strictNullChecks` and `noImplicitAny` are off). Write new
  code as if it were strict anyway: explicit types, null checks, no `any`, no
  suppression comments. Don't change the tsconfig unless asked.
- Don't log secrets, signed URLs or request bodies containing personal data. Use Nest's
  `Logger`, not `console.log`.
- Make focused changes; don't refactor or reformat code the task doesn't touch.

## Testing

- Add a focused test for every changed behaviour or bug fix. Use a service unit test
  with a mocked `PrismaService`, or a Supertest e2e test for routes, covering the happy
  path, validation errors and not-found cases.
- The e2e suite needs a database. Point `DATABASE_URL` at a throwaway local database,
  never at production. For example, with the Docker stack running:
  `docker compose exec -T db createdb -U postgres pk_e2e`, then
  `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/pk_e2e npx prisma migrate deploy`
  and `DATABASE_URL=… npm run test:e2e`; drop the database afterwards.
  `test/security.e2e-spec.ts` covers the guards, validation and download checks.
- `test/app.e2e-spec.ts` expects `GET /` to return "Hello World!". Update it if you
  change that route.

## Validation

Run lint, type check, `npm test` and `npm run build`. For API changes, also call the
changed endpoints against the running local API. Report what you ran and what failed,
and say which failures already existed.

## Git

- Branch from `dev-latest` with a name like `feat/kebab-name` or `fix/kebab-name`.
  `dev-latest` goes into `master` by pull request.
- Conventional Commits with a scope (`fix(content): …`, `fix(deploy): …`), grouped by
  feature. No AI attribution or `Co-Authored-By` trailers.
- Don't merge, push or deploy unless asked. The deploy targets are Vercel
  (`npm run vercel-build`) and Railway, which starts on the `PORT` it assigns.
