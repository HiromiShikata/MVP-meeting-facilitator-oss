import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { createNodeSqliteDatabase } from "./src/adapter/repository/d1/nodeSqliteDatabase";
import handler from "./worker";

const retentionRun = vi.hoisted(() =>
	vi.fn().mockResolvedValue({ deletedMeetingIds: [] }),
);
const dueRun = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const syncRun = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const apiFetch = vi.hoisted(() => vi.fn());
vi.mock("./src/adapter/endpoint/rest/createFacilitatorApp", () => ({
	createFacilitatorApp: () => ({ fetch: apiFetch }),
}));
const retentionPassThrough = vi.hoisted(() => ({ enabled: false }));
vi.mock(
	"./src/domain/usecase/MeetingRetentionPurge",
	async (importOriginal) => {
		const actual =
			await importOriginal<
				typeof import("./src/domain/usecase/MeetingRetentionPurge")
			>();
		return {
			MeetingRetentionPurge: class {
				readonly real: InstanceType<typeof actual.MeetingRetentionPurge>;
				constructor(
					deps: ConstructorParameters<typeof actual.MeetingRetentionPurge>[0],
				) {
					this.real = new actual.MeetingRetentionPurge(deps);
				}
				run(date: Date) {
					return retentionPassThrough.enabled
						? this.real.run(date)
						: retentionRun(date);
				}
			},
		};
	},
);
vi.mock("./src/domain/usecase/MeetingBotDueLaunch", () => ({
	MeetingBotDueLaunch: class {
		run = dueRun;
	},
}));
vi.mock("./src/adapter/endpoint/scheduled/CalendarInvitationSyncRun", () => ({
	CalendarInvitationSyncRun: syncRun,
}));

describe("scheduled retention", () => {
	it("exports a scheduled Worker handler", () => {
		expect(typeof (handler as { scheduled?: unknown }).scheduled).toBe(
			"function",
		);
	});
});

const environment = {
	DB: {},
	RECORDINGS: {},
	ASSETS: { fetch: vi.fn() },
	FACILITATOR_ENABLED: "true",
} as never;

const indexHtml = "<!doctype html><title>app</title><div id=root></div>";
const staticFiles: Record<string, { type: string; body: string }> = {
	"/": { type: "text/html; charset=utf-8", body: indexHtml },
	"/assets/app.js": { type: "text/javascript", body: "console.log(1)" },
	"/assets/app.css": { type: "text/css", body: "body{margin:0}" },
};

const assetsFetch = async (request: Request) => {
	const file = staticFiles[new URL(request.url).pathname];
	return file
		? new Response(file.body, { headers: { "content-type": file.type } })
		: new Response("not found", { status: 404 });
};

const openEnvironment = () =>
	({
		DB: {},
		RECORDINGS: {},
		MEETING_BOT: {},
		ASSETS: { fetch: vi.fn(assetsFetch) },
		FACILITATOR_ENABLED: "true",
	}) as never;

const closedValues: { name: string; bindings: Record<string, string> }[] = [
	{ name: "unset", bindings: {} },
	{ name: '"false"', bindings: { FACILITATOR_ENABLED: "false" } },
	{ name: '"TRUE"', bindings: { FACILITATOR_ENABLED: "TRUE" } },
	{ name: '"1"', bindings: { FACILITATOR_ENABLED: "1" } },
	{ name: "empty", bindings: { FACILITATOR_ENABLED: "" } },
];

const closedEnvironment = (bindings: Record<string, string>) => {
	const dataAccess = vi.fn();
	const assets = vi.fn(assetsFetch);
	const database = createDatabase().db;
	const env = {
		...bindings,
		get DB() {
			dataAccess("DB");
			return database;
		},
		get RECORDINGS() {
			dataAccess("RECORDINGS");
			return {};
		},
		MEETING_BOT: {},
		ASSETS: { fetch: assets },
	};
	return { env: env as never, dataAccess, assets };
};

const send = (path: string, env: never, init?: RequestInit) =>
	handler.fetch(new Request(`https://facilitator.example${path}`, init), env);

describe("scheduled worker", () => {
	it("exports a scheduled Worker handler", () => {
		expect(typeof (handler as { scheduled?: unknown }).scheduled).toBe(
			"function",
		);
	});

	it("runs retention only for the existing 03:00 cron", async () => {
		retentionRun.mockClear();
		dueRun.mockClear();
		syncRun.mockClear();
		await handler.scheduled(
			{ cron: "0 3 * * *", scheduledTime: Date.parse("2026-12-28T03:00:00Z") },
			{
				DB: createDatabase().db,
				RECORDINGS: {},
				ASSETS: { fetch: vi.fn() },
				...requiredSecrets,
			} as never,
		);
		expect(retentionRun).toHaveBeenCalledOnce();
		expect(dueRun).not.toHaveBeenCalled();
		expect(syncRun).not.toHaveBeenCalled();
	});

	it("runs the due launch list once for the per-minute cron", async () => {
		retentionRun.mockClear();
		dueRun.mockClear();
		syncRun.mockClear().mockResolvedValue(undefined);
		const scheduledTime = Date.parse("2026-12-28T12:00:00Z");
		await handler.scheduled({ cron: "* * * * *", scheduledTime }, environment);
		expect(retentionRun).not.toHaveBeenCalled();
		expect(dueRun).toHaveBeenCalledOnce();
		expect(dueRun).toHaveBeenCalledWith(new Date(scheduledTime));
		expect(syncRun).toHaveBeenCalledWith(
			expect.objectContaining({
				env: environment,
				invitations: expect.objectContaining({
					receive: expect.any(Function),
					cancelByCalendarEventId: expect.any(Function),
				}),
			}),
		);
	});

	it("runs sync before launch even when sync fails and aggregates both failures", async () => {
		const order: string[] = [];
		syncRun.mockImplementationOnce(async () => {
			order.push("sync");
			throw new Error("sync failed");
		});
		dueRun.mockImplementationOnce(async () => {
			order.push("launch");
			throw new Error("launch failed");
		});
		const failure = await handler
			.scheduled(
				{
					cron: "* * * * *",
					scheduledTime: Date.parse("2026-12-28T12:00:00Z"),
				},
				environment,
			)
			.catch((error: unknown) => error as AggregateError);
		expect(order).toEqual(["sync", "launch"]);
		expect(failure).toBeInstanceOf(AggregateError);
		expect(failure.errors).toHaveLength(2);
	});

	it("ignores unknown cron expressions", async () => {
		retentionRun.mockClear();
		dueRun.mockClear();
		await handler.scheduled(
			{ cron: "5 * * * *", scheduledTime: Date.now() },
			environment,
		);
		expect(retentionRun).not.toHaveBeenCalled();
		expect(dueRun).not.toHaveBeenCalled();
	});
});

const DAY_MS = 86400000;
const daysAgo = (days: number) =>
	new Date(Date.now() - days * DAY_MS).toISOString();

const createDatabase = () => {
	const raw = new DatabaseSync(":memory:");
	for (const migration of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((file) => file.endsWith(".sql"))
		.sort())
		raw.exec(
			readFileSync(resolve(process.cwd(), "migrations", migration), "utf8"),
		);
	return { raw, db: createNodeSqliteDatabase(raw) };
};

const mailFromSesBody = (body: string) => {
	const request = JSON.parse(body) as {
		Destination: { ToAddresses: string[] };
		Content: {
			Simple: { Subject: { Data: string }; Body: { Text: { Data: string } } };
		};
	};
	return {
		to: request.Destination.ToAddresses[0],
		subject: request.Content.Simple.Subject.Data,
		text: request.Content.Simple.Body.Text.Data,
	};
};

const requiredSecrets = {
	SECRET_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64url"),
	CODE_HASH_KEY: Buffer.alloc(32, 3).toString("base64url"),
	SES_REGION: "ap-northeast-1",
	SES_ACCESS_KEY_ID: "AKIAEXAMPLETESTKEY",
	SES_SECRET_ACCESS_KEY: "ses-test-secret",
	MAIL_FROM_ADDRESS: "from@example.test",
	OPERATOR_EMAIL: "ops@example.test",
};

const paidEnvironment = {
	PAID_SIGN_UP_ENABLED: "true",
	APP_BASE_URL: "https://app.example.test",
	STRIPE_SECRET_KEY: "sk_test_example",
	STRIPE_WEBHOOK_SECRET: "whsec_example",
	PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN: "1000",
	PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN: "1100",
	PAID_PLAN_INCLUDED_MEETING_MINUTES: "60",
	PAID_PLAN_STRIPE_PRICE_ID: "price_example",
	PAID_PLAN_STRIPE_TAX_RATE_ID: "txr_example",
};

const scheduledEnvironment = ({
	failRecordingDelete = true,
}: {
	failRecordingDelete?: boolean;
} = {}) => {
	const { raw, db } = createDatabase();
	const deletedKeys: string[] = [];
	const bucket = {
		delete: async (key: string) => {
			if (failRecordingDelete && key === "recordings/old.mp4")
				throw new Error("R2 delete failed for recordings/old.mp4");
			deletedKeys.push(key);
		},
	};
	raw
		.prepare(
			"INSERT INTO tenants (id, company_name, slug, status, created_at, retention_days) VALUES ('tenant-a', 'A', 'a', 'active', ?, 30)",
		)
		.run(daysAgo(500));
	raw
		.prepare(
			"INSERT INTO tenants (id, company_name, slug, status, created_at) VALUES ('tenant-ended', 'E', 'e', 'active', ?)",
		)
		.run(daysAgo(500));
	raw
		.prepare(
			"INSERT INTO meetings (id, tenant_id, organization_id, calendar_event_id, title, starts_at, ends_at, meet_url, status) VALUES ('meeting-old', 'tenant-a', 'org-a', 'event-a', 'old', ?, ?, 'https://meet.example.test/a', 'ended')",
		)
		.run(daysAgo(400), daysAgo(400));
	raw
		.prepare(
			"INSERT INTO meeting_recordings (meeting_id, object_key, thumbnail_key, size_bytes) VALUES ('meeting-old', 'recordings/old.mp4', NULL, 1)",
		)
		.run();
	raw
		.prepare(
			"INSERT INTO tenant_contracts (tenant_id, plan_id, status, deletion_scheduled_at_iso) VALUES ('tenant-ended', 'standard', 'ended', ?)",
		)
		.run(daysAgo(1));
	raw
		.prepare(
			"INSERT INTO users (id, tenant_id, name, email, status, created_at) VALUES ('user-ended', 'tenant-ended', 'u', 'u@example.test', 'active', ?)",
		)
		.run(daysAgo(500));
	raw
		.prepare(
			"INSERT INTO tenant_data_exports (id, tenant_id, requested_by_user_id, status, object_key, requested_at_iso) VALUES ('export-ended', 'tenant-ended', 'user-ended', 'ready', 'tenant-exports/tenant-ended/e.json', ?)",
		)
		.run(daysAgo(10));
	raw
		.prepare(
			"INSERT INTO operator_error_kinds (kind, first_occurred_at_iso) VALUES ('GET /x TypeError', ?)",
		)
		.run(daysAgo(3));
	raw
		.prepare(
			"INSERT INTO operator_error_daily_counts (kind, utc_date, count) VALUES ('GET /x TypeError', ?, 2)",
		)
		.run(daysAgo(3).slice(0, 10));
	const env = {
		DB: db as unknown as D1Database,
		RECORDINGS: bucket as unknown as R2Bucket,
		ASSETS: {} as never,
		...requiredSecrets,
		...paidEnvironment,
	};
	return { raw, env, deletedKeys };
};

const hoursFromNow = (hours: number) =>
	new Date(Date.now() + hours * 3600000).toISOString();

const insertVerification = (
	raw: DatabaseSync,
	id: string,
	email: string,
	expiresAtIso: string,
	signedUpAtIso: string | null,
) =>
	raw
		.prepare(
			"INSERT INTO user_email_verifications (id, email, code_hash, expires_at_iso, last_sent_at_iso, failed_attempt_count, used_at_iso, signed_up_at_iso) VALUES (?, ?, 'code-hash', ?, ?, 0, NULL, ?)",
		)
		.run(id, email, expiresAtIso, expiresAtIso, signedUpAtIso);

const remainingVerificationIds = (raw: DatabaseSync): string[] =>
	(
		raw
			.prepare("SELECT id FROM user_email_verifications ORDER BY id")
			.all() as Array<{ id: string }>
	).map((row) => row.id);

const runScheduled = (env: unknown) =>
	(
		handler as unknown as {
			scheduled: (controller: unknown, env: unknown) => Promise<void>;
		}
	).scheduled({ cron: "0 3 * * *" }, env);

describe("scheduled daily work", () => {
	beforeEach(() => {
		retentionPassThrough.enabled = true;
	});
	afterEach(() => {
		retentionPassThrough.enabled = false;
		vi.unstubAllGlobals();
	});

	it("purges the due tenant and sends the error summary even when a meeting recording cannot be deleted, and ends the run as failed", async () => {
		const { raw, env, deletedKeys } = scheduledEnvironment();
		const mails: Array<{ subject: string; text: string }> = [];
		vi.stubGlobal(
			"fetch",
			async (_input: unknown, init?: { body?: string }) => {
				mails.push(mailFromSesBody(init?.body ?? "{}"));
				return new Response("{}", { status: 200 });
			},
		);

		await expect(
			(
				handler as unknown as {
					scheduled: (controller: unknown, env: unknown) => Promise<void>;
				}
			).scheduled({ cron: "0 3 * * *" }, env),
		).rejects.toThrow("R2 delete failed for recordings/");

		expect(
			(
				raw
					.prepare(
						"SELECT COUNT(*) AS n FROM users WHERE tenant_id = 'tenant-ended'",
					)
					.get() as { n: number }
			).n,
		).toBe(0);
		expect(deletedKeys).toContain("tenant-exports/tenant-ended/e.json");
		expect(mails.map((mail) => mail.subject)).toEqual([
			"[facilitator] 定期処理が失敗: MeetingRetentionPurge",
			"[facilitator] 1日の集計: GET /x TypeError",
		]);
		expect(mails[0]?.text).toContain("エラーの種類: Error");
		expect(mails[1]?.text).toContain("2 件");
	});

	it("deletes an unsigned verification row 24 hours after its code expired, and keeps younger unsigned rows and rows that led to a sign-up", async () => {
		const { raw, env } = scheduledEnvironment({ failRecordingDelete: false });
		vi.stubGlobal("fetch", async () => new Response("{}", { status: 200 }));
		raw
			.prepare(
				"INSERT INTO users (id, tenant_id, name, email, status, created_at) VALUES ('user-signed-up', 'tenant-a', 'u', 'signed-up@example.test', 'active', ?)",
			)
			.run(daysAgo(500));
		insertVerification(
			raw,
			"expired-25h",
			"expired25@example.test",
			hoursFromNow(-25),
			null,
		);
		insertVerification(
			raw,
			"expired-23h",
			"expired23@example.test",
			hoursFromNow(-23),
			null,
		);
		insertVerification(
			raw,
			"not-expired",
			"pending@example.test",
			hoursFromNow(1),
			null,
		);
		insertVerification(
			raw,
			"signed-up-long-ago",
			"signed-up@example.test",
			daysAgo(400),
			daysAgo(400),
		);

		await expect(runScheduled(env)).resolves.toBeUndefined();

		expect(remainingVerificationIds(raw)).toEqual([
			"expired-23h",
			"not-expired",
			"signed-up-long-ago",
		]);
	});

	it("reports a failed verification-row purge as a failed TenantDataPurge part, and still runs the expiry cleanup after it", async () => {
		const { raw, env } = scheduledEnvironment({ failRecordingDelete: false });
		const mails: Array<{ subject: string; text: string }> = [];
		vi.stubGlobal(
			"fetch",
			async (_input: unknown, init?: { body?: string }) => {
				mails.push(mailFromSesBody(init?.body ?? "{}"));
				return new Response("{}", { status: 200 });
			},
		);
		insertVerification(
			raw,
			"ended-member",
			"u@example.test",
			daysAgo(1),
			daysAgo(30),
		);
		insertVerification(
			raw,
			"expired-unsigned",
			"expired@example.test",
			hoursFromNow(-48),
			null,
		);
		raw.exec(
			"CREATE TRIGGER block_verification_delete BEFORE DELETE ON user_email_verifications WHEN OLD.email = 'u@example.test' BEGIN SELECT RAISE(ABORT, 'verification delete failed'); END;",
		);

		await expect(runScheduled(env)).rejects.toBeInstanceOf(AggregateError);

		const subjects = mails.map((mail) => mail.subject);
		expect(subjects).toContain("[facilitator] 定期処理が失敗: TenantDataPurge");
		expect(subjects).not.toContain(
			"[facilitator] 定期処理が失敗: MeetingRetentionPurge",
		);
		expect(
			mails.find(
				(mail) =>
					mail.subject === "[facilitator] 定期処理が失敗: TenantDataPurge",
			)?.text,
		).toContain("エラーの種類: AggregateError");
		expect(remainingVerificationIds(raw)).toEqual(["ended-member"]);
	});
});

describe("open worker fetch", () => {
	it.each(["/api/auth/session", "/api/bot/meetings/due"])(
		"passes %s to the API",
		async (path) => {
			apiFetch.mockReset().mockResolvedValue(new Response("api"));
			const response = await send(path, openEnvironment());
			expect(await response.text()).toBe("api");
			expect(apiFetch).toHaveBeenCalledOnce();
			expect(new URL(apiFetch.mock.calls[0][0].url).pathname).toBe(path);
		},
	);

	it.each(["/", "/login", "/kakuu/meetings?q=&status=", "/assets/missing.js"])(
		"answers %s with the app index",
		async (path) => {
			apiFetch.mockReset();
			const response = await send(path, openEnvironment());
			expect(response.status).toBe(200);
			expect(await response.text()).toBe(indexHtml);
			expect(apiFetch).not.toHaveBeenCalled();
		},
	);

	it.each(["/assets/app.js", "/assets/app.css"])(
		"serves the existing static file %s",
		async (path) => {
			const response = await send(path, openEnvironment());
			expect(response.status).toBe(200);
			expect(response.headers.get("content-type")).toBe(staticFiles[path].type);
			expect(await response.text()).toBe(staticFiles[path].body);
		},
	);

	it("falls back to the app index for a POST asset request after reading its body", async () => {
		const assets = vi.fn(async (request: Request) => {
			await request.text();
			return new URL(request.url).pathname === "/"
				? new Response(indexHtml)
				: new Response("not found", { status: 404 });
		});
		const env = { ...openEnvironment(), ASSETS: { fetch: assets } } as never;

		const response = await send("/kakuu/meetings", env, {
			method: "POST",
			body: "meeting details",
		});

		expect(response.status).toBe(200);
		expect(await response.text()).toBe(indexHtml);
		expect(assets).toHaveBeenCalledTimes(2);
	});
});

describe("browser protection headers", () => {
	const protection = {
		"content-security-policy": "frame-ancestors 'none'",
		"x-frame-options": "DENY",
		"x-content-type-options": "nosniff",
		"referrer-policy": "strict-origin-when-cross-origin",
	};
	const protectionOf = (response: Response) =>
		Object.fromEntries(
			Object.keys(protection).map((name) => [name, response.headers.get(name)]),
		);
	const fetchFrom = (url: string, env: Parameters<typeof send>[1]) =>
		handler.fetch(new Request(url), env as never);

	it.each([
		["screen", "/", 200],
		["screen route", "/login", 200],
		["static file", "/assets/app.js", 200],
		["API answer", "/api/meetings", 200],
		["API not found", "/api/missing", 404],
		["API failure", "/api/meetings", 500],
	])("are on the %s response", async (_name, path, status) => {
		apiFetch.mockReset().mockResolvedValue(new Response("api", { status }));
		const response = await fetchFrom(
			`https://app.example.test${path}`,
			openEnvironment(),
		);
		expect(response.status).toBe(status);
		expect(protectionOf(response)).toEqual(protection);
		expect(response.headers.get("strict-transport-security")).toBe(
			"max-age=31536000",
		);
	});

	it("are on the answers of a closed worker", async () => {
		const { env } = closedEnvironment(closedValues[0].bindings);
		for (const path of ["/", "/api/meetings"])
			expect(
				protectionOf(await fetchFrom(`https://app.example.test${path}`, env)),
			).toEqual(protection);
	});

	it("leave Strict-Transport-Security off a plain http response", async () => {
		const response = await fetchFrom(
			"http://localhost:8787/",
			openEnvironment(),
		);
		expect(protectionOf(response)).toEqual(protection);
		expect(response.headers.has("strict-transport-security")).toBe(false);
	});

	it("do not repeat a header the response already has and keep its other headers", async () => {
		const headers = new Headers({
			"x-frame-options": "DENY",
			"x-content-type-options": "nosniff",
			"content-type": "audio/mpeg",
			location: "https://checkout.example.test/session",
		});
		headers.append("set-cookie", "first=1");
		headers.append("set-cookie", "second=2");
		apiFetch
			.mockReset()
			.mockResolvedValue(new Response(null, { status: 302, headers }));
		const response = await fetchFrom(
			"https://app.example.test/api/sign-on",
			openEnvironment(),
		);
		expect(response.status).toBe(302);
		expect(protectionOf(response)).toEqual(protection);
		expect(response.headers.get("content-type")).toBe("audio/mpeg");
		expect(response.headers.get("location")).toBe(
			"https://checkout.example.test/session",
		);
		expect(response.headers.getSetCookie()).toEqual(["first=1", "second=2"]);
	});
});

describe.each(closedValues)("closed worker ($name)", ({ bindings }) => {
	it.each([
		{ method: "GET", path: "/api/" },
		{ method: "GET", path: "/api/auth/session" },
		{ method: "POST", path: "/api/auth/login" },
		{ method: "GET", path: "/api/bot/meetings/due" },
		{ method: "PUT", path: "/api/bot/meetings/meeting-1/status" },
	])(
		"rejects $method $path without touching data",
		async ({ method, path }) => {
			apiFetch.mockReset().mockResolvedValue(new Response("api"));
			const { env, dataAccess, assets } = closedEnvironment(bindings);
			const response = await send(path, env, {
				method,
				headers: { authorization: "Bearer test-bot-token" },
			});
			expect(response.status).toBe(503);
			expect(await response.json()).toEqual({
				error: { code: "facilitatorDisabled" },
			});
			expect(apiFetch).not.toHaveBeenCalled();
			expect(dataAccess).not.toHaveBeenCalled();
			expect(assets).not.toHaveBeenCalled();
		},
	);

	it.each([
		"/",
		"/login",
		"/kakuu/meetings",
		"/index.html",
		"/assets/app.js",
		"/assets/app.css",
	])("shows only the preparing page at %s", async (path) => {
		const { env, dataAccess, assets } = closedEnvironment(bindings);
		const response = await send(path, env);
		expect(response.status).toBe(503);
		expect(response.headers.get("content-type")).toBe(
			"text/html; charset=utf-8",
		);
		expect(response.headers.get("cache-control")).toBe("no-store");
		const html = await response.text();
		expect(html).toMatch(/<html[^>]*\slang="ja"/);
		expect(html).toMatch(/<title>準備中です<\/title>/);
		expect(html.match(/<h[1-6][\s>]/g)).toHaveLength(1);
		expect(html).toMatch(/<h([1-6])[^>]*>\s*準備中です\s*<\/h\1>/);
		const visibleText = html
			.replace(/<(head|style|script)[\s>][\s\S]*?<\/\1>/g, "")
			.replace(/<[^>]*>/g, "")
			.trim();
		expect(visibleText).toBe("準備中です");
		expect(html).not.toMatch(/<(script|link|img|iframe|form|input)[\s>]/);
		expect(dataAccess).not.toHaveBeenCalled();
		expect(assets).not.toHaveBeenCalled();
	});

	it("does not read the calendar or launch bots on the per-minute cron", async () => {
		syncRun.mockClear().mockResolvedValue(undefined);
		dueRun.mockClear().mockResolvedValue(undefined);
		const { env } = closedEnvironment(bindings);
		await handler.scheduled(
			{ cron: "* * * * *", scheduledTime: Date.parse("2026-12-28T12:00:00Z") },
			env,
		);
		expect(syncRun).not.toHaveBeenCalled();
		expect(dueRun).not.toHaveBeenCalled();
	});

	it("still purges expired records on the 03:00 cron", async () => {
		retentionRun.mockClear();
		const { env } = closedEnvironment(bindings);
		const scheduledTime = Date.parse("2026-12-28T03:00:00Z");
		await handler.scheduled({ cron: "0 3 * * *", scheduledTime }, env);
		expect(retentionRun).toHaveBeenCalledOnce();
		expect(retentionRun).toHaveBeenCalledWith(new Date(scheduledTime));
	});
});
