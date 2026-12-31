import { DatabaseSync } from "node:sqlite";
import { createHmac, randomBytes } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import handler from "../../../../worker";
import { createNodeSqliteDatabase } from "../../repository/d1/nodeSqliteDatabase";
import type {
	D1RepositoryDatabase,
	D1RepositoryStatement,
} from "../../repository/d1/D1RepositoryDatabase";

const ORIGIN = "https://facilitator.example.test";
const WEBHOOK_SECRET = "whsec_e2e";
const START_ISO = "2026-12-28T00:00:00.000Z";
const DAY_MS = 24 * 60 * 60 * 1000;

const base64UrlKey = () => randomBytes(32).toString("base64url");

type SentMail = { to: string; subject: string; text: string };

const sesRequestToMail = (body: string): SentMail => {
	const request = JSON.parse(body) as {
		Destination: { ToAddresses: string[] };
		Content: {
			Simple: { Subject: { Data: string }; Body: { Text: { Data: string } } };
		};
	};
	return {
		to: request.Destination.ToAddresses[0] as string,
		subject: request.Content.Simple.Subject.Data,
		text: request.Content.Simple.Body.Text.Data,
	};
};

class FakeRecordingBucket {
	readonly objects = new Map<string, Uint8Array>();
	async put(key: string, value: ArrayBuffer | ArrayBufferView | string) {
		this.objects.set(
			key,
			new Uint8Array(await new Response(value as BodyInit).arrayBuffer()),
		);
	}
	async get(key: string) {
		const bytes = this.objects.get(key);
		if (!bytes) return null;
		return { body: new Response(bytes).body, size: bytes.length };
	}
	async delete(key: string) {
		this.objects.delete(key);
	}
}

const jsonResponse = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});

function createDatabase() {
	const database = new DatabaseSync(":memory:");
	for (const file of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((name) => name.endsWith(".sql"))
		.sort())
		database.exec(
			readFileSync(resolve(process.cwd(), "migrations", file), "utf8"),
		);
	database.exec(`
INSERT INTO terms_document_versions (id, kind, markdown_body, effective_from_iso) VALUES
 ('terms-tos', 'termsOfService', '# Terms of service', '2026-01-01T00:00:00.000Z'),
 ('terms-pp', 'privacyPolicy', '# Privacy policy', '2026-01-01T00:00:00.000Z'),
 ('terms-sct', 'specifiedCommercialTransactions', '# Commercial transactions', '2026-01-01T00:00:00.000Z');
`);
	const base = createNodeSqliteDatabase(database);
	const db: D1RepositoryDatabase & {
		batch: (statements: D1RepositoryStatement[]) => Promise<unknown[]>;
	} = {
		...base,
		batch: async (statements) => {
			database.exec("BEGIN");
			try {
				const results: unknown[] = [];
				for (const statement of statements) results.push(await statement.run());
				database.exec("COMMIT");
				return results;
			} catch (error) {
				database.exec("ROLLBACK");
				throw error;
			}
		},
	};
	return { database, db };
}

const paidEnv = (db: unknown, bucket: FakeRecordingBucket) => ({
	DB: db,
	RECORDINGS: bucket,
	ASSETS: { fetch: async () => new Response("asset") },
	SECRET_ENCRYPTION_KEY: base64UrlKey(),
	CODE_HASH_KEY: base64UrlKey(),
	SES_REGION: "ap-northeast-1",
	SES_ACCESS_KEY_ID: "test-ses-access-id",
	SES_SECRET_ACCESS_KEY: "e2e-ses-secret",
	MAIL_FROM_ADDRESS: "no-reply@facilitator.example.test",
	OPERATOR_EMAIL: "operator@facilitator.example.test",
	BOT_API_TOKEN: "bot-e2e",
	FACILITATOR_ENABLED: "true",
	PAID_SIGN_UP_ENABLED: "1",
	APP_BASE_URL: ORIGIN,
	STRIPE_SECRET_KEY: "sk_test_e2e",
	STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
	PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN: "10000",
	PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN: "11000",
	PAID_PLAN_INCLUDED_MEETING_MINUTES: "600",
	PAID_PLAN_STRIPE_PRICE_ID: "price_standard_e2e",
	PAID_PLAN_STRIPE_TAX_RATE_ID: "txr_standard_e2e",
});

function installFakeNetwork(
	mails: SentMail[],
	stripeCalls: { path: string; body: string }[],
) {
	const fake = async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = new URL(input instanceof Request ? input.url : String(input));
		if (/^email\.[a-z0-9-]+\.amazonaws\.com$/.test(url.hostname)) {
			mails.push(sesRequestToMail(String(init?.body)));
			return jsonResponse({ MessageId: `mail-${mails.length}` });
		}
		if (url.hostname === "api.stripe.com") {
			stripeCalls.push({ path: url.pathname, body: String(init?.body ?? "") });
			if (url.pathname === "/v1/checkout/sessions") {
				const parameters = new URLSearchParams(String(init?.body ?? ""));
				if (
					[...parameters.keys()].some((key) =>
						key.startsWith("payment_method_types["),
					)
				)
					return jsonResponse(
						{
							error: {
								message:
									"The `payment_method_types` parameter is no longer supported when creating a Checkout Session.",
							},
						},
						400,
					);
				return jsonResponse({
					id: "cs_e2e",
					url: "https://checkout.stripe.test/cs_e2e",
				});
			}
			return jsonResponse({ id: "sub_1" });
		}
		throw new Error(`unexpected network call: ${url.href}`);
	};
	vi.stubGlobal("fetch", fake);
}

const sessionCookieOf = (response: Response) => {
	const header = response.headers.get("set-cookie") ?? "";
	const match = /facilitator_session=([^;]+)/.exec(header);
	if (!match) throw new Error("no session cookie");
	return `facilitator_session=${match[1]}`;
};

describe("paid SaaS golden path through the Worker", () => {
	let bucket: FakeRecordingBucket;
	let database: DatabaseSync;
	let db: ReturnType<typeof createDatabase>["db"];
	let mails: SentMail[];
	let stripeCalls: { path: string; body: string }[];
	let env: ReturnType<typeof paidEnv>;

	const call = (
		method: string,
		path: string,
		options: {
			body?: unknown;
			cookie?: string;
			raw?: string;
			headers?: Record<string, string>;
		} = {},
	) => {
		const headers: Record<string, string> = {
			origin: ORIGIN,
			...(options.headers ?? {}),
		};
		if (options.body !== undefined || options.raw !== undefined)
			headers["content-type"] = "application/json";
		if (options.cookie) headers.cookie = options.cookie;
		return handler.fetch(
			new Request(`${ORIGIN}${path}`, {
				method,
				headers,
				body:
					options.raw ??
					(options.body === undefined
						? undefined
						: JSON.stringify(options.body)),
			}),
			env as never,
		);
	};

	const signedWebhook = (event: Record<string, unknown>) => {
		const raw = JSON.stringify(event);
		const timestamp = Math.floor(Date.now() / 1000);
		const signature = createHmac("sha256", WEBHOOK_SECRET)
			.update(`${timestamp}.${raw}`)
			.digest("hex");
		return call("POST", "/api/stripe/webhook", {
			raw,
			headers: { "stripe-signature": `t=${timestamp},v1=${signature}` },
		});
	};

	const stripeEvent = (
		id: string,
		type: string,
		object: Record<string, unknown>,
	) => ({
		id,
		object: "event",
		type,
		created: Math.floor(Date.now() / 1000),
		data: { object },
	});

	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date(START_ISO));
		bucket = new FakeRecordingBucket();
		const created = createDatabase();
		database = created.database;
		db = created.db;
		mails = [];
		stripeCalls = [];
		installFakeNetwork(mails, stripeCalls);
		env = paidEnv(db, bucket);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.useRealTimers();
		database.close();
	});

	it("runs sign-up through purge with the paid flag on", async () => {
		expect(
			(
				await call("POST", "/api/sign-up/email", {
					body: { email: "owner@tenant.example.test" },
				})
			).status,
		).toBe(200);
		const code = /(\d{6})/.exec(mails.at(-1)?.text ?? "")?.[1];
		expect(code).toMatch(/^\d{6}$/);
		const verifyResponse = await call("POST", "/api/sign-up/email/verify", {
			body: { email: "owner@tenant.example.test", code },
		});
		expect(verifyResponse.status).toBe(200);
		const verificationId = (
			(await verifyResponse.json()) as { userEmailVerificationId: string }
		).userEmailVerificationId;
		const termsResponse = await call("GET", "/api/terms/current");
		const termsIds = (
			(await termsResponse.json()) as { versions: { id: string }[] }
		).versions.map((version) => version.id);
		expect(termsIds).toHaveLength(3);
		const tenantResponse = await call("POST", "/api/sign-up/tenant", {
			body: {
				userEmailVerificationId: verificationId,
				email: "owner@tenant.example.test",
				companyName: "Tenant E2E Inc.",
				slug: "tenant-e2e",
				name: "Owner E2E",
				password: "a-strong-password-1",
				agreedTermsDocumentVersionIds: termsIds,
			},
		});
		expect(tenantResponse.status).toBe(200);
		const tenantId = ((await tenantResponse.json()) as { tenantId: string })
			.tenantId;
		const cookie = sessionCookieOf(tenantResponse);

		const agreeResponse = await call("POST", "/api/terms/agreements", {
			cookie,
			body: { termsDocumentVersionIds: termsIds },
		});
		expect(agreeResponse.status).toBe(200);

		const beforePayment = await call("GET", "/api/meetings", { cookie });
		expect(beforePayment.status).toBe(403);
		expect(
			((await beforePayment.json()) as { error: { code: string } }).error.code,
		).toBe("tenantAwaitingPayment");

		const checkout = await call("POST", "/api/billing/checkout", {
			cookie,
			body: { planId: "standard" },
		});
		expect(checkout.status).toBe(200);
		expect(((await checkout.json()) as { url: string }).url).toBe(
			"https://checkout.stripe.test/cs_e2e",
		);
		expect(
			stripeCalls.find((call) => call.path === "/v1/checkout/sessions")?.body,
		).toContain("price_standard_e2e");

		const forged = await call("POST", "/api/stripe/webhook", {
			raw: "{}",
			headers: { "stripe-signature": "t=0,v1=bad" },
		});
		expect(forged.status).toBe(400);
		const completed = await signedWebhook(
			stripeEvent("evt_checkout_1", "checkout.session.completed", {
				id: "cs_e2e",
				client_reference_id: tenantId,
				customer: "cus_e2e",
				subscription: "sub_e2e",
				metadata: { product: "meeting-facilitator", tenant_id: tenantId },
			}),
		);
		expect(completed.status).toBe(200);
		expect((await call("GET", "/api/meetings", { cookie })).status).toBe(200);

		const ours = { product: "meeting-facilitator", tenant_id: tenantId };
		const periodStart = Math.floor(Date.now() / 1000);
		const periodEnd = periodStart + 30 * 24 * 60 * 60;
		const invoiceLines = {
			lines: { data: [{ period: { start: periodStart, end: periodEnd } }] },
		};
		expect(
			(
				await signedWebhook(
					stripeEvent("evt_fail_1", "invoice.payment_failed", {
						id: "in_fail_1",
						customer: "cus_e2e",
						amount_due: 11000,
						parent: {
							type: "subscription_details",
							subscription_details: { subscription: "sub_e2e", metadata: ours },
						},
					}),
				)
			).status,
		).toBe(200);
		const failed = await call("GET", "/api/meetings", { cookie });
		expect(
			((await failed.json()) as { error: { code: string } }).error.code,
		).toBe("tenantPaymentFailed");
		expect(
			(
				await signedWebhook(
					stripeEvent("evt_paid_1", "invoice.paid", {
						id: "in_paid_1",
						customer: "cus_e2e",
						amount_due: 11000,
						parent: {
							type: "subscription_details",
							subscription_details: { subscription: "sub_e2e", metadata: ours },
						},
						...invoiceLines,
					}),
				)
			).status,
		).toBe(200);
		expect((await call("GET", "/api/meetings", { cookie })).status).toBe(200);

		const cancel = await call("POST", "/api/billing/cancel", { cookie });
		expect(((await cancel.json()) as { status: string }).status).toBe(
			"cancelScheduled",
		);
		expect(
			(
				await signedWebhook(
					stripeEvent("evt_deleted_1", "customer.subscription.deleted", {
						id: "sub_e2e",
						customer: "cus_e2e",
						current_period_end: periodEnd,
						metadata: ours,
					}),
				)
			).status,
		).toBe(200);
		const ended = await call("GET", "/api/meetings", { cookie });
		expect(
			((await ended.json()) as { error: { code: string } }).error.code,
		).toBe("tenantEnded");

		const exported = await call("POST", "/api/tenant/data-exports", { cookie });
		expect(exported.status).toBe(201);

		const scheduledRow = database
			.prepare(
				"SELECT deletion_scheduled_at_iso AS deletionScheduledAtIso FROM tenant_contracts WHERE tenant_id = ?",
			)
			.get(tenantId) as { deletionScheduledAtIso: string };
		const deletionDueMs = Date.parse(scheduledRow.deletionScheduledAtIso);
		expect(scheduledRow.deletionScheduledAtIso).toBe(
			new Date(periodEnd * 1000 + 90 * DAY_MS).toISOString(),
		);
		const countTenants = () =>
			(
				database
					.prepare("SELECT COUNT(*) AS n FROM tenants WHERE id = ?")
					.get(tenantId) as { n: number }
			).n;
		const runScheduled = () =>
			(
				handler as unknown as {
					scheduled: (c: unknown, e: unknown) => Promise<void>;
				}
			).scheduled({ cron: "0 3 * * *" }, env);
		vi.setSystemTime(new Date(deletionDueMs - DAY_MS));
		await runScheduled();
		expect(countTenants()).toBe(1);
		vi.setSystemTime(new Date(deletionDueMs + 60 * 60 * 1000));
		await runScheduled();
		expect(countTenants()).toBe(0);
	}, 60_000);

	it("answers 404 for every paid sign-up and billing route when the flag is empty", async () => {
		env = { ...env, PAID_SIGN_UP_ENABLED: "" };
		expect(
			(
				await call("POST", "/api/sign-up/email", {
					body: { email: "a@example.test" },
				})
			).status,
		).toBe(404);
		expect((await call("GET", "/api/terms/current")).status).toBe(404);
		expect(
			(
				await call("POST", "/api/billing/checkout", {
					body: { planId: "standard" },
				})
			).status,
		).toBe(404);
		expect(
			(await signedWebhook(stripeEvent("evt_off_1", "invoice.paid", {})))
				.status,
		).toBe(404);
		expect(mails).toHaveLength(0);
	});
});
