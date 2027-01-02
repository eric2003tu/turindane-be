# Umusanzu Wanjye API

The backend of **Umusanzu Wanjye**, a civic-safety platform for Rwanda. Residents report problems in their village; the report goes straight to the office responsible for it, from the cell up to the country, and to the institution in charge of its type (RIB, REG, WASAC, the Fire Brigade…). Nobody has to approve a report first. Leaders send area alerts, plan fixes for Umuganda mornings and answer institutions' requests for news. Administrators run the platform.

It serves every screen of the frontend, [`neighborhood-fe`](https://github.com/eric2003tu/neighborhood-fe).

**Stack:** NestJS 12 · PostgreSQL with Prisma 8 · Redis cache · Swagger · JWT with rotating refresh tokens · Vitest

## Getting started

You need Node.js 22 or newer and a PostgreSQL 15+ database. Redis is optional.

```bash
npm install
cp .env.example .env              # then set DATABASE_URL, and JWT_SECRET for anything shared
docker compose up -d redis        # optional: without REDIS_URL the cache stays in memory
npm run db:migrate                # creates the tables
npm run db:seed                   # Rwanda's places, the institutions and the system administrator
npm run start:dev                 # http://localhost:4000
```

| | |
| --- | --- |
| API | `http://localhost:4000/api` |
| Swagger UI | `http://localhost:4000/docs` |
| OpenAPI JSON | `http://localhost:4000/docs-json` |
| Liveness / readiness | `GET /health`, `GET /ready` |

## Seeding

`npm run db:seed` loads Rwanda's administrative hierarchy (5 provinces, 30 districts, 416 sectors, 2,148 cells and their villages), adds the platform's settings and its 10 public institutions with the types of report each is in charge of, and creates the system administrator. It makes no other account and no report, and it never deletes a row: run it again and it adds only what is missing, so it is safe on a production database.

### The system administrator

The account that runs the platform is the only one the seed makes. Its email, password and name go in `.env`, never in the code:

```bash
SYSTEM_ADMIN_EMAIL=you@example.com
SYSTEM_ADMIN_PASSWORD=at-least-8-characters
SYSTEM_ADMIN_NAME="Your Name"
```

`npm run db:seed:admin` creates that account, or makes the account with that email an active administrator again with this password, and touches nothing else. `npm run db:seed`, `npm run db:seed:geography` and the demo reset create it too, so reloading the sample data keeps it. It starts in Kimihurura, Gasabo, with no phone number: set both on the profile page.

### Sample data

For a public demo, the sample world (a leader for every office, about 3,000 people, 2,600 reports, alerts, messages, ratings and an audit log) is loaded by the demo reset only: with `DEMO_RESET_ENABLED=true`, which the server refuses in production, an administrator calls `POST /api/admin/demo/reset`. It replaces every row, real accounts included, in one transaction. Its accounts sign in with the password **`demo1234`**:

| Role | Email | Sees |
| --- | --- | --- |
| Resident | `aline@demo.rw` | Akintwari village, Kibagabaga cell, Kimironko sector, Gasabo |
| Cell leader | `pacifique@demo.rw` | Kibagabaga cell |
| Sector leader | `bosco@demo.rw` | Kimironko sector |
| District leader | `christine@demo.rw` | Gasabo district |
| Province leader | `gilbert@demo.rw` | City of Kigali |
| National leader | `angelique@demo.rw` | Rwanda |
| Institution (RIB) | `patrick@demo.rw` | Theft, burglary and assault reports, anywhere |
| Institution (WASAC) | `clarisse@demo.rw` | Water reports, anywhere |
| Administrator | `diane@demo.rw` | Everything |
| Administrator (safety) | `grace@demo.rw` | Everything; handles flagged posts |

## How a report moves

1. A resident sends a report. It goes to the **first office with a leader** above the village (usually the cell), and to the **institution in charge of its type**, if one is.
2. The office handling it can work on it, pass it to the next office up, or hand it to an institution. Any leader whose area holds it can take it over at their own level.
3. The institution takes charge, gives it to a member of its team, asks the offices for news, or returns it to the leader.
4. When it is marked resolved, the reporter is asked whether it is really fixed. A "no" reopens it.

The reporter can edit or withdraw the report until someone else acts on it. Anonymous reports hide their author from everyone except administrators. A reporter at the spot can share their phone's location with the report; only they, administrators and the leaders and institutions handling it see those coordinates, and everyone else sees the pin on the map. Neighbours confirm, follow, comment on and flag reports. Leaders can put road, water and similar jobs on the list for the next **Umuganda**, the community work morning on the last Saturday of each month.

## The API

129 operations, all described in Swagger. Every route needs a signed-in user unless marked public. Long lists are paged on the server (`page`, `pageSize`, `sort`, search with `q`), and each list page has a `figures` route for the numbers above it.

| Area | Routes | Who |
| --- | --- | --- |
| Sign-in and accounts | `/auth/*`, `/me`, `/me/activity`, `/me/history`, `/me/counts` | Anyone, with a password or with Google; sign-up creates residents |
| Reports | `/reports`, `/reports/:id/*` | Lists are scoped: `mine`, `following`, `area`, `handling`, `institution`, `assigned`, `flagged`, `all` |
| Report figures | `/reports/summary`, `/reports/status-counts`, `/reports/breakdown`, `/reports/follow-up-status`, `/reports/following` | Counts for list pages and dashboards, in the viewer's scope |
| Landing page | `/reports/showcase`, `/reports/activity`, `/reports/map`, `/analytics/public` | Public |
| Umuganda | `/umuganda`, `/reports/:id/umuganda` | Leaders plan, finish and cancel jobs; the overview names who planned each one |
| Area alerts | `/alerts`, `/alerts/reach` | Leaders send for their area; everyone reads and acknowledges |
| Messages | `/messages`, `/messages/figures`, `/messages/recipients`, `/messages/answers` | Leaders and institutions, with shared institution inboxes; `answers` lists the offices' replies to an institution's requests for news |
| Institutions | `/institutions` (public), `/institutions/figures`, `/institutions/:id/staff` | Administrators add them and give them report types and a leader; the institution's leader manages its team |
| Offices | `/offices/chain`, `/offices/leaders` | The offices above a place, and their leaders |
| Geography | `/geography/*` (public) | Provinces, districts, sectors, cells and villages, with search |
| Dashboards | `/analytics/overview` | Each role sees its own part of the country |
| Weekly digest | `/digest/me`, `/digest/send` | Everyone reads theirs; administrators send it |
| Feedback | `/feedback`, `/feedback/stats`, `/reports/:id/feedback` | Reporters rate how a report was handled; anyone writes about the platform |
| Notifications | `/notifications`, `/notifications/figures`, `/notifications/bulk` | Everyone, filtered by their preferences |
| Translations | `/translations` | Text people write, translated with [MyMemory](https://mymemory.translated.net) and kept in the database |
| Administration | `/users`, `/users/figures`, `/settings`, `/audit`, `/moderation/*`, `/photos`, `/admin/demo/reset` | Administrators |
| Photos | `/media` | Uploads up to 5 MB, JPEG, PNG, WebP or GIF, checked by their content |

Sign-in with Google is on when `GOOGLE_CLIENT_ID` is set, to the OAuth client ID of a Google Cloud project (the frontend sets the same ID). The page sends the ID token Google gives it to `POST /auth/google`, which checks it against Google's keys and signs in the account with its verified email. With no such account it answers `404`, and `POST /auth/google/sign-up` creates a resident with the same token and the person's name, phone and place. Those accounts have no usable password until their owner sets one with "Forgot password".

Translation is on by default (`TRANSLATION_ENABLED`). MyMemory allows more text a day when `MYMEMORY_EMAIL` is set, or with a `MYMEMORY_KEY`. Each text is translated once per language, then served from the database.

Errors keep Nest's shape, `{ statusCode, message, error }`; validation errors list every problem in `message`. A database that is briefly out of reach answers `503` with `Retry-After`.

Rate limits apply per user, or per IP address before sign-in: 300 requests a minute by default. Some routes have their own, lower limit: sign-in, uploads, feedback and sending the digest.

### Who may do what

Permissions are `@nestjs/authorization` policies, the same rules the frontend uses to show its buttons. `GET /reports/:id` returns them as `can`, so the frontend never guesses.

- `RolePolicy` ([src/auth/role.policy.ts](src/auth/role.policy.ts)): administrator, staff, leader, institution.
- `ReportPolicy` ([src/reports/report.policy.ts](src/reports/report.policy.ts)): one ability per action on a report.
- Each feature has its own policy for its records: alerts, institutions.

Administrators pass every check except those that belong to a reporter or a leader. For example, they don't confirm reports or plan Umuganda jobs.

## Caching

Answers that many people ask for are cached in Redis (`REDIS_URL`), or in memory without it:

- report lists and the map;
- dashboard figures and the digest;
- the office chain for a place;
- institutions, settings, alerts and feedback stats.

Each group of answers sits under a versioned namespace. When the data changes, the service bumps the version after the transaction commits, so stale answers are never served and no keys need scanning. Dates and binary data come back with their types. A slow or failing Redis is logged and skipped: the request goes to the database.

## Project layout

```
src/
  main.ts, app.setup.ts     bootstrap; setup shared with the e2e test
  app.module.ts             one import per feature
  config/                   environment schema (zod), checked at startup
  prisma/contract.prisma    the database schema (Prisma 8 contract)
  database/, cache/         the database client and the cache service
  common/                   pagination, text, places, periods, error filter
  domain/                   Rwanda's geography and the rules shared with the frontend
  auth/ users/              sign-in, tokens, accounts, the offices chain
  reports/                  reading, lifecycle, handling, community, Umuganda
  alerts/ messages/ institutions/ geography/ media/
  notifications/ feedback/ analytics/ audit/ moderation/ settings/ demo/
  badges/ translation/       counts for the sidebar; translating what people write
  seed/                     the demo world and the script that loads it
migrations/app/             migrations, planned from the contract
test/                       end-to-end test
```

Each feature folder has its module, controller, service, DTOs and, where it needs one, a repository and a policy. Controllers only handle HTTP. Services hold the rules. Responses are always DTOs, never database rows.

## Database

The schema lives in [src/prisma/contract.prisma](src/prisma/contract.prisma). After changing it:

```bash
npx prisma contract emit                  # regenerates contract.json and contract.d.ts
npx prisma migration plan --name <change> # writes a migration under migrations/app/
npm run db:migrate                        # applies pending migrations
```

Times are stored in UTC. "Today", the periods on dashboards and Umuganda dates are counted in Kigali time (`TZ=Africa/Kigali` by default).

## Tests

```bash
npm test             # unit tests: policies, figures, the cache codec, the demo data
npm run test:e2e     # the whole app against DATABASE_URL; needs the demo data
```

## Production

- Set `NODE_ENV=production`, a `JWT_SECRET` of at least 32 bytes, `REDIS_URL` and `CORS_ORIGINS`. The app refuses to start without the secret, or with `DEMO_RESET_ENABLED=true`.
- Build once (`npm run build`), then `npm start`, which runs the compiled `dist/main.js`. Never start with `nest start` in production: it compiles everything again, and checking this project's types takes several GB of memory, more than a small instance has. Apply migrations as a release step (`npm run db:migrate`), not from every instance.
- On Render: build command `npm install && npm run build`, start command `npm start`, health check path `/health`. Render sets `PORT`. Everything else goes under Environment, since `.env` is not in the repository.
- Logs are JSON lines on stdout, with passwords and tokens redacted.
- On SIGTERM, `/health` answers 503 for a second so the load balancer stops sending traffic; then the app closes its database connections.
- Monitoring uses [NestJS Observe](https://docs.nestjs.com/observability): run `npx @nestjs/observe link` once to connect the project.
