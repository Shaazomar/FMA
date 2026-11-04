# Student Accommodation Management System

Manages student applications, room allocation, rental contracts, rent, cleaning, maintenance and documents for properties across multiple landlords. Five roles: Admin, Staff, Landlord, Student and Cleaner.

Built with Next.js 16, TypeScript, PostgreSQL, Prisma 7, Tailwind CSS and shadcn/ui.

## Run locally

Requires Node.js 22. PostgreSQL runs from npm, so Docker is not needed.

```bash
npm install
cp .env.example .env
# Set APP_SECRET and CRON_SECRET: openssl rand -hex 32

npm run dev
```

`npm run dev` starts the local database, applies migrations, seeds demo data if the database is empty, and then starts the app. Ctrl+C stops the app and the database it started. It leaves alone a database that was already running, and it skips all of these steps if `DATABASE_URL` points to another host.

Open http://localhost:3000. Every demo account uses the password `DemoPassword123!`. The admin also needs the Admin Access Code. Create one with `npm run admin:code` and put the printed `ADMIN_ACCESS_CODE_HASH=...` line in `.env`.

There is no public sign-up. The admin invites staff, landlords, cleaners and students from Settings → Users, and staff can invite students. Each invitation is a single-use link. See [docs/ACCESS.md](docs/ACCESS.md).

| Role | Email |
| --- | --- |
| Admin | admin@example.com |
| Staff | staff@example.com, staff2@example.com |
| Landlord | landlord@example.com, landlord2@example.com |
| Student | student@example.com, student2@example.com |
| Cleaner | cleaner@example.com, cleaner2@example.com |

External services run as labelled sandboxes until credentials are set. Emails, including invitation links, are written to `.data/sandbox-mail.log`.

To run the app locally against Neon instead, put the Neon strings in `.env.neon` and run `set -a; . ./.env.neon; set +a; npm run dev`. `npm run dev` never starts, migrates or seeds a remote database.

## Secrets

Credentials live only in git-ignored `.env` files (`.env`, `.env.neon`) and in the hosting platform's secret settings, never in code or chat. `npm run check:secrets` fails if a credential appears in any file git would commit; it runs in CI. After `git init`, enable the same check before every commit with `git config core.hooksPath .githooks`. The logger masks database passwords in anything it writes.

## Tests

```bash
npm test             # unit and integration, against an isolated real PostgreSQL
npm run build && npm run test:e2e   # browser tests against the production build
npx playwright install chromium     # once, before the first browser run
npm run typecheck && npm run lint
```

## Documentation

- [Architecture, permissions, threat model, open questions](docs/ARCHITECTURE.md)
- [Connecting real providers](docs/INTEGRATIONS.md)
- [Deployment, Neon and operations](docs/DEPLOYMENT.md)
- [Accounts, invitations and admin access](docs/ACCESS.md)
- [Status against the brief](docs/CHECKLIST.md)

## Code layout

- `src/app`: routes. Admin and staff share `(backoffice)/[area]`.
- `src/modules/*/service.ts`: business rules. Every function takes the authenticated `Actor`.
- `src/modules/*/actions.ts`: Server Actions that validate input and call a service.
- `src/lib/permissions`: role grants and the record-scope filters.
- `src/lib/integrations`: one live and one sandbox adapter per provider.
- `prisma/migrations`: includes hand-written constraints such as the anti-double-booking rule.
