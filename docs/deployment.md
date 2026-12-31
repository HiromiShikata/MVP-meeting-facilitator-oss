# Production deployment

The Deploy workflow requires the GitHub secret `CLOUDFLARE_API_TOKEN`. Its token needs Account Workers Scripts Write, Workers Containers Write, D1 Write, Workers R2 Storage Write, and Account Settings Read permissions. On the zone, it needs Workers Routes Write. No DNS edit permission is required for a custom domain ([Cloudflare authorization](https://developers.cloudflare.com/workers/authorization/workers/)). The hostname should have no existing DNS record; a non-interactive `wrangler deploy` overrides conflicting records or origins without asking.

## GitHub configuration

| Variable | Meaning |
|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account identifier |
| `CLOUDFLARE_D1_DATABASE_ID` | Production D1 database identifier |
| `APP_BASE_URL` | Public application origin |
| `SES_REGION` | Amazon SES region |
| `MAIL_FROM_ADDRESS` | Outgoing mail sender |
| `PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN` | Monthly plan price excluding tax |
| `PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN` | Monthly plan price including tax |
| `PAID_PLAN_INCLUDED_MEETING_MINUTES` | Included monthly meeting minutes |
| `PAID_PLAN_STRIPE_PRICE_ID` | Stripe Price identifier |
| `PAID_PLAN_STRIPE_TAX_RATE_ID` | Stripe Tax Rate identifier |
| `VOICE_COST_LIMIT_USD` | Required positive number: per-meeting estimated GPT-Live cost cap in USD |
| `PAID_SIGN_UP_ENABLED` | Optional `true`, `1`, `false`, or `0` |

Plain values in the Cloudflare dashboard are removed by every deploy because the workflow writes the complete `[vars]` table.

## Worker secrets

| Required | Secrets |
|---|---|
| Always | `SECRET_ENCRYPTION_KEY`, `BOT_API_TOKEN`, `BOT_PROFILE_ENCRYPTION_KEY`, `OPENAI_API_KEY` |
| When paid sign-up is on | `CODE_HASH_KEY`, `SES_ACCESS_KEY_ID`, `SES_SECRET_ACCESS_KEY`, `OPERATOR_EMAIL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` |
| Optional | `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_CALENDAR_CLIENT_ID`, `GOOGLE_CALENDAR_CLIENT_SECRET`, `GOOGLE_CALENDAR_REFRESH_TOKEN`, `MEETING_BOT_ADDRESS`, `MEETING_BOT_ACCOUNT` |

Put each secret with `npx wrangler secret put NAME`. Answering yes creates the Worker when it does not exist yet.

## First deploy and paid sign-up

1. Create the D1 database `facilitator-mvp` and the R2 buckets `facilitator-recordings` and `facilitator-bot-profiles`.
2. Register the GitHub variables and `CLOUDFLARE_API_TOKEN`.
3. Put each Worker secret with `npx wrangler secret put NAME`.
4. Run the Deploy workflow with target `production`.

To open paid sign-up, put the paid secrets, set `PAID_SIGN_UP_ENABLED=true`, and rerun. To close it, delete that variable or set it empty and rerun. Closing removes the paid sign-up and contract routes, billing routes, paid plans and paid feature routes, and the paid-only pricing, billing, sign-up and contract screens from the application; the base auth, user, meeting, invitation, role and admin APIs continue, as do contract-based suspension, two-factor verification for users who enabled it, and deletion 90 days after contract end. Closing does not cancel Stripe subscriptions.

`VOICE_COST_LIMIT_USD` is the per-meeting cap on estimated GPT-Live cost, calculated at USD 0.05 per minute with a one-minute margin. After consent, reaching the cap closes only the voice session: recording, captions and result upload continue, but spoken stop requests stop working. Before consent, the bot leaves without recording. Set it to a required positive number.

## Rollback

For code, run `npx wrangler rollback`. This is blocked across Durable Object class migrations or when a bound resource was deleted, and it does not revert connected resources such as D1. For the database, use D1 Time Travel with the bookmark written to the workflow job summary by `scripts/record-production-rollback-point.mjs`; run `npx wrangler d1 time-travel restore facilitator-mvp --bookmark=<bookmark>`, which restores by overwriting the database in place, and redeploy the previous Worker version. Official retention is 30 days on Workers Paid and 7 days on the Free plan. The workflow records the bookmark before migrations.
