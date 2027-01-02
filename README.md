# Facilitator

A web app for facilitating meetings. It lists meetings with their details, recordings, transcripts, and participation consent records. It also provides facilitator screens for running a session and a hand-off to a bot that joins online meetings.

Status: under development (MVP). Not production-ready, and the data model and screens may change.

## Stack

TypeScript, Cloudflare Workers, D1, R2, shadcn/ui.

## Configuration

No credentials or deployment identifiers are included in this repository. Provide your own values for database and storage bindings, and supply secrets through environment variables or your platform's secret store.

`FACILITATOR_ENABLED` is closed by default. For production, set the GitHub repository variable to `true` to open the application; leave it unset or empty to keep it closed. Any other value stops the production deployment before it writes `wrangler.toml`. The Deploy workflow passes this variable on every production deployment, so changing it requires rerunning the workflow.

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

## Environment variables

The Worker reads these bindings from the environment. Set them as Cloudflare secrets for deployment, and in `.dev.vars` for `wrangler dev`. Never commit their values.

Required while paid sign-up is on (`PAID_SIGN_UP_ENABLED` is `true` or `1`, see below). When one is missing, the Worker fails with an error that names every missing value. While paid sign-up is off, none of these is required, and only `SECRET_ENCRYPTION_KEY` is read, when present. `SECRET_ENCRYPTION_KEY` is needed for two-factor login whether or not paid sign-up is on: without it, `POST /api/login/two-factor` answers 503 `twoFactorKeyMissing`.

- `SECRET_ENCRYPTION_KEY`: base64url AES-GCM key that encrypts stored secrets.
- `CODE_HASH_KEY`: base64url 32-byte HMAC-SHA256 key that hashes 6-digit codes (sign-up verification and password reset).
- `MAIL_SENDER`: set to `console` only for `wrangler dev` end-to-end runs. The Worker then logs each mail's recipient and subject instead of sending it. Leave it unset in production.
- `SES_REGION`: AWS region of the Amazon SES account that sends mail, such as `ap-northeast-1`.
- `SES_ACCESS_KEY_ID`: access key ID of an IAM user allowed to call `ses:SendEmail`.
- `SES_SECRET_ACCESS_KEY`: secret access key paired with `SES_ACCESS_KEY_ID`.
- `MAIL_FROM_ADDRESS`: sender address for outgoing mail.
- `OPERATOR_EMAIL`: operator address that receives error notifications.
- `FACILITATOR_ENABLED`: production repository variable; `true` opens the application, while unset or empty keeps every request on the preparing page and returns 503. Other values are rejected by the deployment preparation script.

Optional.

- `BOT_API_TOKEN`: bearer token for the meeting bot API (see below).
- `OPENAI_API_KEY`: key for minutes and voice adapters.
- `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`: Google login (see below).

Paid sign-up. `PAID_SIGN_UP_ENABLED` is empty by default, which keeps sign-up and contract routes returning 404. Setting it to `true` or `1` turns the paid flow on and requires every value below. Setting it to `false` or `0` (or leaving it empty or unset) keeps the paid flow off. Any other value is a configuration error that names `PAID_SIGN_UP_ENABLED`. When a required value is missing while the flow is on, the Worker fails with an error that names every missing value.

- `PAID_SIGN_UP_ENABLED`: `true` or `1` enables paid sign-up; `invited` enables it for listed addresses; `false`, `0`, or empty disables it. `PAID_SIGN_UP_INVITED_EMAILS` is a Worker secret used only with `invited`.
- `APP_BASE_URL`: public origin of the app, used for the Stripe Checkout success, cancel and return redirects.
- `STRIPE_SECRET_KEY`: Stripe secret key for the REST API.
- `STRIPE_WEBHOOK_SECRET`: secret that verifies signed Stripe webhooks at `/api/stripe/webhook`.
- `PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN`: monthly plan price in yen, tax excluded. Whole positive number.
- `PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN`: monthly plan price in yen, tax included. Whole positive number.
- `PAID_PLAN_INCLUDED_MEETING_MINUTES`: meeting minutes included in each monthly plan. Whole positive number.
- `PAID_PLAN_STRIPE_PRICE_ID`: Stripe price ID for the monthly plan.
- `PAID_PLAN_STRIPE_TAX_RATE_ID`: Stripe tax rate ID applied to the monthly subscription.

Local run with `wrangler dev` reads `.dev.vars` in the project root. Apply migrations to local D1 first, as shown in Local development. Keep `.dev.vars` out of version control.

Production resources are the Worker `facilitator-mvp`, D1 database `facilitator-mvp`, R2 buckets `facilitator-recordings` and `facilitator-bot-profiles`, Durable Object binding `MEETING_BOT`, and Worker assets in `./dist`.

Production deployment uses the GitHub Actions secret `CLOUDFLARE_API_TOKEN` and repository variables for non-secret configuration. Follow [the deployment guide](docs/deployment.md) for permissions, Worker secrets, rollout, and rollback.

Set `BOT_PROFILE_ENCRYPTION_KEY` to base64-encoded 32-byte key material, then run `node container/bot-profile.mjs seal <profileDir> <outFile>`. Upload the result to the exact key `bot-profile.tar.gz.enc` in bucket `facilitator-bot-profiles` with `npx wrangler r2 object put facilitator-bot-profiles/bot-profile.tar.gz.enc --file <outFile> --remote`. Never commit the profile, key, or encrypted bytes.

Local development runs `npm run db:migrate:local`, `npm run db:seed:local`, then `npm run dev`. When the every-minute scheduled handler runs, if all three `GOOGLE_CALENDAR_*` bindings are unset, invitation synchronization is skipped and due bots are still launched. If only some are set, the handler errors. The Vite dev server does not trigger Cloudflare cron handlers automatically; `MEETING_BOT_ADDRESS` and `MEETING_BOT_ACCOUNT` are still used by bot launching. That handler synchronizes invitations before launching due meetings. Put local Worker values in `.dev.vars`. Export `SEED_TENANT_COMPANY_NAME`, `SEED_TENANT_SLUG`, and `SEED_TENANT_MAIL_DOMAIN` in the shell for seeding; the seed command has no tenant fallback and exits naming any missing variable. The Deploy workflow is manual and has a required `target` input: `check` builds the bot base and final Docker images only; `production` additionally installs dependencies, builds web assets, applies remote D1 migrations, and runs `wrangler deploy`. It does not configure Worker secrets.

Rollback for a `production` deploy: before the migrations, the workflow step `node scripts/record-production-rollback-point.mjs facilitator-mvp` reads the Cloudflare D1 Time Travel bookmark from `wrangler d1 time-travel info --json` and the row counts of the tables that migrations `0009`, `0013`, `0015` and `0018` touch (`meeting_facilitators`, `roles`, `tenant_audit_logs`, `users`). A table that does not exist yet (a first deploy) is recorded as absent. It also records how many mixed-case e-mail addresses in `users` migration `0018` will change. The summary is written to the run summary. It fails closed when no bookmark is returned, so nothing migrates without one. Time Travel keeps a database restorable for 30 days on the Workers Paid plan and 7 days on the free plan. To undo a migration, run `npx wrangler d1 time-travel restore facilitator-mvp --bookmark=<bookmark from the run summary>` and then redeploy the previous Worker version. The step needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, and it only reads data.

To seed production D1, export `SEED_SUPERADMIN_EMAIL`, `SEED_SUPERADMIN_PASSWORD`, `SEED_TENANT_COMPANY_NAME`, `SEED_TENANT_SLUG`, `SEED_TENANT_MAIL_DOMAIN`, `CLOUDFLARE_API_TOKEN`, and `CLOUDFLARE_ACCOUNT_ID`, fill the placeholder database ID first, then run `node scripts/seed.mjs --production`. Prepare the placeholder with `node scripts/prepare-production-deploy.mjs wrangler.toml`; that command also requires `CLOUDFLARE_D1_DATABASE_ID`.

## Bot API and runner

The meeting bot authenticates with `Authorization: Bearer $BOT_API_TOKEN`. It receives invitations at `PUT /api/bot/invitations/:calendarEventId`, obtains due meetings from `GET /api/bot/meetings/due?tenantSlug=<slug>&before=<ISO>`, launches with `GET /api/bot/meetings/:id/launch`, updates consent status at `PUT /api/bot/meetings/:id/status`, uploads recordings through the multipart recording upload endpoints and thumbnails through the thumbnail endpoint, and reports transcript and consent results at `PUT /api/bot/meetings/:id/result`. Bot routes do not use cookie authentication or browser Origin checks.

Google login requires the deployment secrets `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`. Register `https://<origin>/api/auth/google/callback` as the Google OAuth redirect URI. The login page reads the enabled state from `GET /api/auth/config`; the client bundle never receives the client secret.

Run the local runner with `node scripts/bot-runner.mjs run <meetingId>` or `node scripts/bot-runner.mjs due <tenantSlug> <beforeISO>` after setting `FACILITATOR_URL`, `BOT_API_TOKEN`, `BOT_COMMAND`, `OPENAI_API_KEY`, and a positive `VOICE_COST_LIMIT_USD`. The launch response supplies the bot account. The Worker reads `OPENAI_API_KEY` for minutes and voice adapters and `BOT_API_TOKEN` for bot authentication. These values must be supplied as deployment secrets, never committed.

Create the first SuperAdmin locally with `SUPERADMIN_EMAIL=admin@example.com SUPERADMIN_PASSWORD='a-strong-password' node scripts/create-superadmin.mjs`. Add `--remote` only when applying the generated change to the deployed D1; omit it for local D1. Use `--print` to print the SQL without applying it.

## License

MIT. See [LICENSE](LICENSE).
