import { describe, expect, it, vi } from "vitest";

const retentionRun = vi.hoisted(() =>
	vi.fn().mockResolvedValue({ deletedMeetingIds: [] }),
);
const dueRun = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const syncRun = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const apiFetch = vi.hoisted(() => vi.fn());
vi.mock("./src/adapter/endpoint/rest/createFacilitatorApp", () => ({
	createFacilitatorApp: () => ({ fetch: apiFetch }),
}));
vi.mock("./src/domain/usecase/MeetingRetentionPurge", () => ({
	MeetingRetentionPurge: class {
		run = retentionRun;
	},
}));
vi.mock("./src/domain/usecase/MeetingBotDueLaunch", () => ({
	MeetingBotDueLaunch: class {
		run = dueRun;
	},
}));
vi.mock("./src/adapter/endpoint/scheduled/CalendarInvitationSyncRun", () => ({
	CalendarInvitationSyncRun: syncRun,
}));

import handler from "./worker";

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
	const env = {
		...bindings,
		get DB() {
			dataAccess("DB");
			return {};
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
		await handler.scheduled(
			{ cron: "0 3 * * *", scheduledTime: Date.parse("2026-12-28T03:00:00Z") },
			environment,
		);
		expect(retentionRun).toHaveBeenCalledOnce();
		expect(dueRun).not.toHaveBeenCalled();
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
