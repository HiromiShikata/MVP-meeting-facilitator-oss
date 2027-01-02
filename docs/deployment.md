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
| `PAID_SIGN_UP_ENABLED` | Optional `true`, `1`, `invited`, `false`, or `0` |
| `PAID_SIGN_UP_INVITED_EMAILS` | Worker secret required only with `invited`; comma-separated email addresses |
| `FACILITATOR_ENABLED` | Optional; `true` opens the application, while unset or empty keeps it closed |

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

To open the application, set `FACILITATOR_ENABLED=true` and rerun. A Worker secret named `FACILITATOR_ENABLED`, if one was ever set, survives deploys and overrides the intent of the variable, so delete it with `npx wrangler secret delete FACILITATOR_ENABLED`. To close it, delete that variable or set it empty and rerun. Any other value stops deployment before `wrangler.toml` is written. While closed, every request receives the preparing response; in particular, `POST /api/stripe/webhook` returns 503 and no payment or subscription event is applied. The 03:00 UTC scheduled job still runs its daily purges, including tenant-data deletion 90 days after contract end, but the per-minute job is skipped. Closing does not cancel Stripe subscriptions.

First set `PAID_SIGN_UP_ENABLED=invited` and verify the trial flow, then delete the trial contract. Replace the Stripe key, price, tax rate, and webhook signing secret from test-mode values with live values, then set `PAID_SIGN_UP_ENABLED=true`. To close it, delete that variable or set it empty and rerun. Closing paid sign-up removes the paid sign-up and contract routes, billing routes, the plan listing route and paid feature routes, and the paid-only pricing, billing, sign-up and contract screens from the application. The `PAID_PLAN_*` values still define the plan of existing contracts while they stay set, so keep them until every contract has ended; the base auth, user, meeting, invitation, role and admin APIs continue, as do contract-based suspension, two-factor verification for users who enabled it, and deletion 90 days after contract end.

## Closing a production that has contracts

Closing the application does not stop Stripe billing. While closed, `POST /api/stripe/webhook` returns 503, so no payment or subscription event is applied. Before reopening, check that the webhook endpoint is still enabled in the Stripe Dashboard.

In live mode, Stripe retries delivery for up to three days with exponential backoff. Reopening within that window lets pending retries update contracts ([Stripe automatic retries](https://docs.stripe.com/webhooks#automatic-retries)). Do not keep a production with active contracts closed for longer than three days: Stripe keeps charging while the application is closed.

For events whose retries have been exhausted, the Stripe Dashboard **Resend** action works up to 15 days after event creation. The Stripe CLI command `stripe events resend <event_id> --webhook-endpoint=<endpoint_id>` works up to 30 days ([Stripe manual retries](https://docs.stripe.com/webhooks#manual-retries)). List undelivered events with `GET /v1/events?delivery_success=false`; Stripe only returns events from the last 30 days ([Stripe process undelivered events](https://docs.stripe.com/webhooks/process-undelivered-events)). Resend events in creation order. `TenantStripeEventApply` rejects duplicate event IDs and stale subscription events by creation time, so creation order prevents an older event from superseding a newer contract state.

The application has no job that reads current subscription state back from Stripe; only webhook delivery updates contracts. After more than 30 days closed, missed events cannot be redelivered through the listed Stripe mechanisms. Compare each tenant contract with the Stripe Dashboard and reconcile the records manually.

The 03:00 UTC scheduled job continues to delete tenant data 90 days after contract end while the application is closed. A contract whose end event was never applied is not marked ended, so its 90-day deletion period does not begin until that event is applied.

`VOICE_COST_LIMIT_USD` is the per-meeting cap on estimated GPT-Live cost, calculated at USD 0.05 per minute with a one-minute margin. After consent, reaching the cap closes only the voice session: recording, captions and result upload continue, but spoken stop requests stop working. Before consent, the bot leaves without recording. Set it to a required positive number.

To stop new paid sign-ups while production has contracts, keep the Stripe secrets and `PAID_PLAN_*` values set, set `PAID_SIGN_UP_ENABLED=invited`, set `PAID_SIGN_UP_INVITED_EMAILS` to the operator's own address only, and rerun the deploy. In `invited` mode the Stripe webhook route and the billing and contract routes stay mounted, so webhook events keep updating contracts, while the invited-email list is checked for sign-up and checkout, so other addresses cannot start a new contract. Setting `PAID_SIGN_UP_ENABLED` to empty instead removes the webhook route and would leave the events above unapplied.

## Rollback

For code, run `npx wrangler rollback`. This is blocked across Durable Object class migrations or when a bound resource was deleted, and it does not revert connected resources such as D1. For the database, use D1 Time Travel with the bookmark written to the workflow job summary by `scripts/record-production-rollback-point.mjs`; run `npx wrangler d1 time-travel restore facilitator-mvp --bookmark=<bookmark>`, which restores by overwriting the database in place, and redeploy the previous Worker version. Official retention is 30 days on Workers Paid and 7 days on the Free plan. The workflow records the bookmark before migrations.

When to roll back: the production job runs `wrangler d1 migrations apply` before `wrangler deploy`. If the migrations succeed and the deploy then fails, or the deployed Worker misbehaves, the database already has the new schema, and `npx wrangler rollback` alone leaves it in place. Restore the database to the bookmark first, then redeploy the previous Worker version if the migrations changed the schema that version reads. Every write made after the bookmark is discarded by the restore, so record the bookmark from the job summary before any other step.
