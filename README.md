# Kalm, backend

The API of Kalm, a private wellbeing app for one person: habits, routines,
mood, sleep, meals, sports, a planner, goals, a journal and an AI assistant.
Built with NestJS, Drizzle and MySQL. There's one account and no sign-up. The
webapp is in the repository `kalm-frontend`.

## Start it on your computer

Needs Node 20+, pnpm and Docker Desktop.

Copy `.env.example` to `.env.dev` and fill in at least `DATABASE_URL` (the
user and password are in `docker-compose.yml`), `AUTH_JWT_SECRET` and
`SEED_*`. Then:

```
pnpm install
pnpm start:dev          MySQL (port 3307) and the API on http://localhost:3100
pnpm db:migrate:dev     once, and after a new migration
pnpm db:seed:dev        once: creates your account, or resets its password
pnpm db:seed:demo:dev   optional: six weeks of made-up data to look around in
```

The settings are in `.env.dev` (never in git); `.env.example` explains each
one. Your sign-in is `SEED_EMAIL` and `SEED_PASSWORD` there.

## Optional keys

| Setting | Without it |
|---|---|
| `ANTHROPIC_API_KEY` | The free tiers of Gemini and Groq do the work (next row), except looking things up on the trusted sites. With this key only Claude is used. Set a monthly spend limit in the Claude Console. |
| `GEMINI_API_KEY`, `GROQ_API_KEY` | Also without a Claude key, the assistant only looks things up in your guide book by feeling, and plans simple sentences with a day and a time (`src/assistant/quick-plan.ts`); no meal estimates, photos or files. Gemini alone reads photos and PDFs. `GET /api/status` (Settings, AI status) shows how each is doing. |
| `GARMIN_API_KEY` | No Garmin import. Make one at https://connect.garmin.com/app/settings/personalApiToken; it works for a year at most, then make a new one, restart, and change its date in the settings. |
| `VAPID_*` | No push; reminders still show in the app. |
| `R2_*` | Photos are kept in the folder `uploads` instead of a Cloudflare R2 bucket. |

What the assistant can change is in `src/assistant/actions.kinds.ts`; it does so with the
services and DTOs of the app's own screens (`kinds.service.ts`). Every change can be undone in
the chat, and deleting waits for a tap. A new part of the app needs a kind there too. The tools
made from them are in `tools.ts`: the ones few messages need are only sent along when the
message is about them, or when the AI asks for them.

The AI models themselves are in `src/ai`, and planning whole days in `src/planning`. What the
app can work out itself never goes to an AI: simple sentences with a day and a time, which days
"plan my week" means (`plan-range.ts`), and what overlaps (`overlaps.ts`).

What goes to the AI (Claude, or else Gemini and Groq) is in `src/assistant/assistant.prompt.ts`
and `context.service.ts`, and what its tools read. Workouts from Garmin
are left out. Words that point to
a crisis are caught in `src/assistant/crisis.ts`, before any AI.

The weekly report (`src/report`) is written from Monday 9:00 on about the week before, or when asked on
Track. A sentence with a number that wasn't in the data is left out.

## Checks

```
pnpm lint
pnpm test
node --env-file .env.dev scripts/smoke.mjs    the API while it runs
```

## Put it online

`pnpm package:hosting` makes `release/kalm-backend.zip` for a Node.js app in
DirectAdmin: upload it, "Run NPM Install", startup file `dist/main.js`, and
the settings of `.env.example` as environment variables. With
`RUN_MIGRATIONS=true` it makes its own tables. Use new secrets there, not the
ones of `.env.dev`, and run `pnpm db:seed` once against that database.

Or as a container, with the `Dockerfile`: the same settings, persistent storage
on `/data/uploads` for the photos, and `/api/health/ping` to see whether it runs.
Run only one at a time. To make the account there: `node dist/drizzle/seed.js`
in the container, with `SEED_*` set. On MySQL 8 without TLS, which is only fine on
a private network, `DATABASE_URL` ends in `?allowPublicKeyRetrieval=true`.

The reminders and the hourly Garmin import run inside the app, so the hosting
has to keep it running, also when nobody visits.
