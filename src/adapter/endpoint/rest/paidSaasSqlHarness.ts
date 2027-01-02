import { DatabaseSync } from "node:sqlite";
import { createHmac, randomBytes } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, vi } from "vitest";
import handler from "../../../../worker";
import { createNodeSqliteDatabase } from "../../repository/d1/nodeSqliteDatabase";
import type {
	D1RepositoryDatabase,
	D1RepositoryStatement,
} from "../../repository/d1/D1RepositoryDatabase";

export const ORIGIN = "https://facilitator.example.com";
export const OPERATOR_EMAIL = "operator@example.com";
export const OWNER_EMAIL = "owner@example.com";
export const OWNER_PASSWORD = "a-strong-password-1";
export const START_ISO = "2026-12-28T00:00:00.000Z";
export const DAY_MS = 24 * 60 * 60 * 1000;
const WEBHOOK_SECRET = "whsec_example";
const PRODUCT = "meeting-facilitator";

export type SentMail = { to: string; subject: string; text: string };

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
export type StripeSessionStatus = "open" | "complete";

const base64UrlKey = () => randomBytes(32).toString("base64url");

const jsonResponse = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});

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
		return { body: new Response(bytes as BodyInit).body, size: bytes.length };
	}
	async delete(key: string) {
		this.objects.delete(key);
	}
}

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
	const sql: D1RepositoryDatabase & {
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
	return { database, sql };
}

export function createPaidSaasHarness() {
	const { database, sql } = createDatabase();
	const bucket = new FakeRecordingBucket();
	const mails: SentMail[] = [];
	const stripeRequests: { method: string; path: string; body: string }[] = [];
	const sessions = new Map<
		string,
		{ status: StripeSessionStatus; url: string }
	>();
	let stripeDown = false;
	let failingQueries: RegExp | null = null;

	const db = {
		...sql,
		prepare: (query: string) => {
			if (failingQueries?.test(query))
				throw new Error(`simulated database outage: ${query}`);
			return sql.prepare(query);
		},
	};

	const env = {
		DB: db,
		RECORDINGS: bucket,
		ASSETS: { fetch: async () => new Response("asset") },
		SECRET_ENCRYPTION_KEY: base64UrlKey(),
		CODE_HASH_KEY: base64UrlKey(),
		SES_REGION: "ap-northeast-1",
		SES_ACCESS_KEY_ID: "AKIAEXAMPLEHARNESS",
		SES_SECRET_ACCESS_KEY: "example-ses-secret",
		MAIL_FROM_ADDRESS: "no-reply@example.com",
		OPERATOR_EMAIL,
		BOT_API_TOKEN: "bot-example",
		FACILITATOR_ENABLED: "true",
		PAID_SIGN_UP_ENABLED: "1",
		APP_BASE_URL: ORIGIN,
		STRIPE_SECRET_KEY: "sk_test_example",
		STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
		PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN: "10000",
		PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN: "11000",
		PAID_PLAN_INCLUDED_MEETING_MINUTES: "600",
		PAID_PLAN_STRIPE_PRICE_ID: "price_standard_example",
		PAID_PLAN_STRIPE_TAX_RATE_ID: "txr_standard_example",
	};

	const fetchFake = async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = new URL(input instanceof Request ? input.url : String(input));
		if (/^email\.[a-z0-9-]+\.amazonaws\.com$/.test(url.hostname)) {
			mails.push(sesRequestToMail(String(init?.body)));
			return jsonResponse({ MessageId: `mail-${mails.length}` });
		}
		if (url.hostname === "api.stripe.com") {
			if (stripeDown) throw new Error("connect ECONNREFUSED 203.0.113.9:443");
			const method = init?.method ?? "GET";
			stripeRequests.push({
				method,
				path: url.pathname,
				body: String(init?.body ?? ""),
			});
			if (method === "POST" && url.pathname === "/v1/billing_portal/sessions")
				return jsonResponse({ url: "https://portal.example.test/session" });
			if (method === "POST" && url.pathname === "/v1/checkout/sessions") {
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
				const id = `cs_${sessions.size + 1}`;
				const checkoutUrl = `https://checkout.stripe.example.com/${id}`;
				sessions.set(id, { status: "open", url: checkoutUrl });
				return jsonResponse({ id, status: "open", url: checkoutUrl });
			}
			const match = /^\/v1\/checkout\/sessions\/([^/]+)$/.exec(url.pathname);
			if (method === "GET" && match) {
				const session = sessions.get(decodeURIComponent(match[1] ?? ""));
				if (!session) return jsonResponse({ error: {} }, 404);
				return jsonResponse({
					id: match[1],
					status: session.status,
					url: session.status === "open" ? session.url : null,
				});
			}
			return jsonResponse({ id: "sub_unused" });
		}
		throw new Error(`unexpected network call: ${url.href}`);
	};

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

	const sessionCookieOf = (response: {
		headers: { get(name: string): string | null };
	}) => {
		const header = response.headers.get("set-cookie") ?? "";
		const match = /facilitator_session=([^;]+)/.exec(header);
		if (!match) throw new Error("no session cookie");
		return `facilitator_session=${match[1]}`;
	};

	const codeIn = (text: string) => {
		const code = /(\d{6})/.exec(text)?.[1];
		if (!code) throw new Error("no six-digit code in the mail");
		return code;
	};

	const signUpOwner = async () => {
		await call("POST", "/api/sign-up/email", { body: { email: OWNER_EMAIL } });
		const verifyResponse = await call("POST", "/api/sign-up/email/verify", {
			body: { email: OWNER_EMAIL, code: codeIn(mails.at(-1)?.text ?? "") },
		});
		const verificationId = (
			(await verifyResponse.json()) as { userEmailVerificationId: string }
		).userEmailVerificationId;
		const termsIds = (
			(await (await call("GET", "/api/terms/current")).json()) as {
				versions: { id: string }[];
			}
		).versions.map((version) => version.id);
		const tenantResponse = await call("POST", "/api/sign-up/tenant", {
			body: {
				userEmailVerificationId: verificationId,
				email: OWNER_EMAIL,
				companyName: "Tenant Example Inc.",
				slug: "tenant-example",
				name: "Owner Example",
				password: OWNER_PASSWORD,
				agreedTermsDocumentVersionIds: termsIds,
			},
		});
		const tenantId = ((await tenantResponse.json()) as { tenantId: string })
			.tenantId;
		const cookie = sessionCookieOf(tenantResponse);
		await call("POST", "/api/terms/agreements", {
			cookie,
			body: { termsDocumentVersionIds: termsIds },
		});
		return { tenantId, cookie };
	};

	const checkoutSessionIds = () => [...sessions.keys()];

	const payCheckout = (sessionId: string) => {
		const session = sessions.get(sessionId);
		if (!session) throw new Error(`no checkout session ${sessionId}`);
		session.status = "complete";
	};

	const completedEvent = (
		tenantId: string,
		eventId: string,
		subscriptionId: string,
	) =>
		signedWebhook(
			stripeEvent(eventId, "checkout.session.completed", {
				id: `cs_${sessions.size}`,
				client_reference_id: tenantId,
				customer: "cus_example",
				subscription: subscriptionId,
				metadata: { product: PRODUCT, tenant_id: tenantId },
			}),
		);

	const deletedEvent = (
		tenantId: string,
		eventId: string,
		subscriptionId: string,
		periodEndSeconds: number,
	) =>
		signedWebhook(
			stripeEvent(eventId, "customer.subscription.deleted", {
				id: subscriptionId,
				customer: "cus_example",
				current_period_end: periodEndSeconds,
				metadata: { product: PRODUCT, tenant_id: tenantId },
			}),
		);

	const query = <T>(sql: string, ...values: string[]) =>
		database.prepare(sql).all(...values) as T[];

	return {
		env,
		mails,
		stripeRequests,
		bucket,
		call,
		signUpOwner,
		checkoutSessionIds,
		payCheckout,
		completedEvent,
		deletedEvent,
		signedWebhook,
		stripeEvent,
		sessionCookieOf,
		async loginOwner() {
			const response = await call("POST", "/api/login", {
				body: { email: OWNER_EMAIL, password: OWNER_PASSWORD },
			});
			expect(response.status).toBe(200);
			return sessionCookieOf(response);
		},
		codeIn,
		query,
		setStripeDown(value: boolean) {
			stripeDown = value;
		},
		failQueriesMatching(pattern: RegExp | null) {
			failingQueries = pattern;
		},
		start() {
			vi.useFakeTimers({ toFake: ["Date"] });
			vi.setSystemTime(new Date(START_ISO));
			vi.stubGlobal("fetch", fetchFake);
		},
		stop() {
			vi.unstubAllGlobals();
			vi.useRealTimers();
			database.close();
		},
	};
}

export type PaidSaasHarness = ReturnType<typeof createPaidSaasHarness>;
