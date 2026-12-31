# Facilitator

A web app for facilitating meetings. It lists meetings with their details, recordings, transcripts, and participation consent records. It also provides facilitator screens for running a session and a hand-off to a bot that joins online meetings.

Status: under development (MVP). Not production-ready, and the data model and screens may change.

## Stack

TypeScript, Cloudflare Workers, D1, R2, shadcn/ui.

## Configuration

No credentials or deployment identifiers are included in this repository. Provide your own values for database and storage bindings, and supply secrets through environment variables or your platform's secret store.

`FACILITATOR_ENABLED` is closed by default. Set it to `true` to open the application. For production, persist the setting as a Worker secret so a later deploy keeps it:

```sh
npx wrangler secret put FACILITATOR_ENABLED
```

For local development, pass the setting to Wrangler Dev:

```sh
npx wrangler dev --var FACILITATOR_ENABLED:true
```

## Local development

```sh
export SEED_SUPERADMIN_EMAIL=aoyama.hanako@platform.example
export SEED_SUPERADMIN_PASSWORD=local-password
npm run db:migrate:local
npm run db:seed:local
npm run dev
npx vitest run src/adapter/endpoint/rest/auth.contract.test.ts
npx playwright test
npm run storybook
```

Production resources are the Worker `facilitator-mvp`, D1 database `facilitator-mvp`, R2 buckets `facilitator-recordings` and `facilitator-bot-profiles`, Durable Object binding `MEETING_BOT`, and Worker assets in `./dist`.

GitHub Actions repository secrets referenced by `.github/workflows/deploy.yml` are `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. The `production` target also needs the GitHub Actions repository variable `CLOUDFLARE_D1_DATABASE_ID`; it replaces the `database_id` placeholder in `wrangler.toml`, and the run fails before any build, naming each missing value. Set Worker secrets separately with `npx wrangler secret put NAME`: `FACILITATOR_URL`, `BOT_API_TOKEN`, `OPENAI_API_KEY`, `VOICE_COST_LIMIT_USD`, `BOT_PROFILE_ENCRYPTION_KEY`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_CALENDAR_CLIENT_ID`, `GOOGLE_CALENDAR_CLIENT_SECRET`, and `GOOGLE_CALENDAR_REFRESH_TOKEN`.

Set `BOT_PROFILE_ENCRYPTION_KEY` to base64-encoded 32-byte key material, then run `node container/bot-profile.mjs seal <profileDir> <outFile>`. Upload the result to the exact key `bot-profile.tar.gz.enc` in bucket `facilitator-bot-profiles` with `npx wrangler r2 object put facilitator-bot-profiles/bot-profile.tar.gz.enc --file <outFile> --remote`. Never commit the profile, key, or encrypted bytes.

Local development runs `npm run db:migrate:local`, `npm run db:seed:local`, then `npm run dev`. The Worker requires the three `GOOGLE_CALENDAR_*` bindings plus `MEETING_BOT_ADDRESS` and `MEETING_BOT_ACCOUNT` when its every-minute scheduled handler runs; the Vite dev server does not trigger Cloudflare cron handlers automatically. That handler synchronizes invitations before launching due meetings. Put local Worker values in `.dev.vars`. Export `SEED_TENANT_COMPANY_NAME`, `SEED_TENANT_SLUG`, and `SEED_TENANT_MAIL_DOMAIN` in the shell for seeding; the seed command has no tenant fallback and exits naming any missing variable. The Deploy workflow is manual and has a required `target` input: `check` builds the bot base and final Docker images only; `production` additionally installs dependencies, builds web assets, applies remote D1 migrations, and runs `wrangler deploy`. It does not configure Worker secrets.

To seed production D1, export `SEED_SUPERADMIN_EMAIL`, `SEED_SUPERADMIN_PASSWORD`, `SEED_TENANT_COMPANY_NAME`, `SEED_TENANT_SLUG`, `SEED_TENANT_MAIL_DOMAIN`, `CLOUDFLARE_API_TOKEN`, and `CLOUDFLARE_ACCOUNT_ID`, fill the placeholder database ID first, then run `node scripts/seed.mjs --production`. Prepare the placeholder with `node scripts/prepare-production-deploy.mjs wrangler.toml`; that command also requires `CLOUDFLARE_D1_DATABASE_ID`.

## Bot API and runner

The meeting bot authenticates with `Authorization: Bearer $BOT_API_TOKEN`. It receives invitations at `PUT /api/bot/invitations/:calendarEventId`, obtains due meetings from `GET /api/bot/meetings/due?tenantSlug=<slug>&before=<ISO>`, launches with `GET /api/bot/meetings/:id/launch`, updates consent status at `PUT /api/bot/meetings/:id/status`, uploads recordings through the multipart recording upload endpoints and thumbnails through the thumbnail endpoint, and reports transcript and consent results at `PUT /api/bot/meetings/:id/result`. Bot routes do not use cookie authentication or browser Origin checks.

Google login requires the deployment secrets `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`. Register `https://<origin>/api/auth/google/callback` as the Google OAuth redirect URI. The login page reads the enabled state from `GET /api/auth/config`; the client bundle never receives the client secret.

Run the local runner with `node scripts/bot-runner.mjs run <meetingId>` or `node scripts/bot-runner.mjs due <tenantSlug> <beforeISO>` after setting `FACILITATOR_URL`, `BOT_API_TOKEN`, `BOT_COMMAND`, `OPENAI_API_KEY`, and a positive `VOICE_COST_LIMIT_USD`. The launch response supplies the bot account. The Worker reads `OPENAI_API_KEY` for minutes and voice adapters and `BOT_API_TOKEN` for bot authentication. These values must be supplied as deployment secrets, never committed.

Create the first SuperAdmin locally with `SUPERADMIN_EMAIL=admin@example.com SUPERADMIN_PASSWORD='a-strong-password' node scripts/create-superadmin.mjs`. Add `--remote` only when applying the generated change to the deployed D1; omit it for local D1. Use `--print` to print the SQL without applying it.

## License

MIT. See [LICENSE](LICENSE).
