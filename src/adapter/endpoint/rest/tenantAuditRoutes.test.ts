import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { createTenantAuditRoutes } from "./tenantAuditRoutes";
import {
	FixedClock,
	InMemoryObjectStorage,
	InMemoryTenantAuditLogRepository,
	InMemoryTenantData,
	InMemoryTenantDataExportRepository,
} from "../../../domain/usecase/testDoubles";

type Permission = "viewAuditLog" | "exportTenantData";

const setup = () => {
	const auditLogs = new InMemoryTenantAuditLogRepository();
	const dataExports = new InMemoryTenantDataExportRepository();
	const storage = new InMemoryObjectStorage();
	const clock = new FixedClock("2026-12-28T00:00:00.000Z");
	const asked: Permission[] = [];
	let counter = 0;
	const app = new Hono();
	app.route(
		"/api",
		createTenantAuditRoutes({
			auditLogs,
			dataExports,
			tenantData: new InMemoryTenantData({
				tenants: [{ id: "tenant-a" }],
				users: [{ id: "u-1", tenant_id: "tenant-a", password_hash: "PH" }],
			}),
			objectStorage: storage,
			clock,
			newId: () => `id-${++counter}`,
			authorize: async (context, permission) => {
				asked.push(permission);
				const user = context.req.header("x-test-user");
				if (!user) return { status: "unauthenticated" as const };
				if (context.req.header("x-test-allowed") !== "1")
					return { status: "forbidden" as const };
				return {
					status: "ok" as const,
					userId: user,
					tenantId: context.req.header("x-test-tenant") ?? "tenant-a",
				};
			},
		}),
	);
	return { app, auditLogs, dataExports, storage, clock, asked };
};

const as = (user = "u-1", tenant = "tenant-a") => ({
	"x-test-user": user,
	"x-test-tenant": tenant,
	"x-test-allowed": "1",
});

const log = (
	id: string,
	tenantId: string,
	occurredAtIso: string,
	userId = "u-1",
) => ({
	id,
	tenantId,
	userId,
	action: "userUpdate" as const,
	targetType: "user",
	targetId: null,
	occurredAtIso,
	clientIp: null,
});

describe("GET /api/tenant/audit-logs", () => {
	it("returns 401 without a user and 403 without the permission", async () => {
		const { app } = setup();
		expect((await app.request("/api/tenant/audit-logs")).status).toBe(401);
		const denied = await app.request("/api/tenant/audit-logs", {
			headers: { "x-test-user": "u-1", "x-test-allowed": "0" },
		});
		expect(denied.status).toBe(403);
	});

	it("lists only this tenant's logs, newest first, filtered by user and period", async () => {
		const { app, auditLogs } = setup();
		auditLogs.logs.push(
			log("l-1", "tenant-a", "2026-12-01T00:00:00.000Z"),
			log("l-2", "tenant-a", "2026-12-03T00:00:00.000Z", "u-2"),
			log("l-3", "tenant-a", "2026-12-05T00:00:00.000Z"),
			log("l-other", "tenant-b", "2026-12-05T00:00:00.000Z"),
		);
		const all = (await (
			await app.request("/api/tenant/audit-logs", { headers: as() })
		).json()) as {
			items: Array<{ id: string }>;
			nextCursor: string | null;
		};
		expect(all.items.map((item) => item.id)).toEqual(["l-3", "l-2", "l-1"]);
		expect(all.nextCursor).toBeNull();

		const byUser = (await (
			await app.request("/api/tenant/audit-logs?userId=u-2", { headers: as() })
		).json()) as {
			items: Array<{ id: string }>;
		};
		expect(byUser.items.map((item) => item.id)).toEqual(["l-2"]);

		const period = (await (
			await app.request(
				"/api/tenant/audit-logs?from=2026-12-02T00:00:00.000Z&to=2026-12-04T00:00:00.000Z",
				{ headers: as() },
			)
		).json()) as { items: Array<{ id: string }> };
		expect(period.items.map((item) => item.id)).toEqual(["l-2"]);
	});

	it("pages with a cursor without repeating or skipping entries", async () => {
		const { app, auditLogs } = setup();
		for (const index of [1, 2, 3, 4, 5])
			auditLogs.logs.push(
				log(`l-${index}`, "tenant-a", `2026-12-0${index}T00:00:00.000Z`),
			);
		const seen: string[] = [];
		let cursor: string | null = null;
		for (let page = 0; page < 5; page += 1) {
			const query = `limit=2${cursor ? `&cursor=${cursor}` : ""}`;
			const body = (await (
				await app.request(`/api/tenant/audit-logs?${query}`, { headers: as() })
			).json()) as {
				items: Array<{ id: string }>;
				nextCursor: string | null;
			};
			seen.push(...body.items.map((item) => item.id));
			cursor = body.nextCursor;
			if (cursor === null) break;
		}
		expect(seen).toEqual(["l-5", "l-4", "l-3", "l-2", "l-1"]);
	});

	it.each([
		"from=yesterday",
		"to=2026-13-40",
		"limit=0",
		"limit=201",
		"limit=abc",
	])("rejects the invalid query %s with 422", async (query) => {
		const { app } = setup();
		const response = await app.request(`/api/tenant/audit-logs?${query}`, {
			headers: as(),
		});
		expect(response.status).toBe(422);
	});
});

describe("tenant data exports", () => {
	it("creates an export readable for 7 days and lists only this tenant's exports", async () => {
		const { app, dataExports, asked } = setup();
		const created = await app.request("/api/tenant/data-exports", {
			method: "POST",
			headers: as(),
		});
		expect(created.status).toBe(201);
		expect(await created.json()).toEqual({
			id: "id-1",
			status: "ready",
			requestedAtIso: "2026-12-28T00:00:00.000Z",
			expiresAtIso: "2027-01-04T00:00:00.000Z",
		});
		expect(asked).toContain("exportTenantData");
		dataExports.exports.push({
			id: "other",
			tenantId: "tenant-b",
			requestedByUserId: "u-9",
			status: "ready",
			objectKey: "tenant-exports/tenant-b/other.json",
			requestedAtIso: "2026-12-28T00:00:00.000Z",
			expiresAtIso: "2027-01-04T00:00:00.000Z",
		});
		const list = (await (
			await app.request("/api/tenant/data-exports", { headers: as() })
		).json()) as {
			items: Array<{ id: string }>;
		};
		expect(list.items.map((item) => item.id)).toEqual(["id-1"]);
	});

	it("downloads the export as an attachment, refuses an expired one, and hides other tenants'", async () => {
		const { app, clock } = setup();
		await app.request("/api/tenant/data-exports", {
			method: "POST",
			headers: as(),
		});
		const download = await app.request(
			"/api/tenant/data-exports/id-1/download",
			{ headers: as() },
		);
		expect(download.status).toBe(200);
		expect(download.headers.get("content-type")).toContain("application/json");
		expect(download.headers.get("content-disposition")).toContain("attachment");
		const body = (await download.json()) as {
			tables: Record<string, unknown[]>;
		};
		expect(body.tables.users?.[0]).not.toHaveProperty("password_hash");

		expect(
			(
				await app.request("/api/tenant/data-exports/id-1/download", {
					headers: as("u-9", "tenant-b"),
				})
			).status,
		).toBe(404);
		expect(
			(
				await app.request("/api/tenant/data-exports/missing/download", {
					headers: as(),
				})
			).status,
		).toBe(404);

		clock.set("2027-01-04T00:00:00.000Z");
		const expired = await app.request(
			"/api/tenant/data-exports/id-1/download",
			{ headers: as() },
		);
		expect(expired.status).toBe(410);
		expect(await expired.json()).toEqual({ error: { code: "exportExpired" } });
	});

	it("streams one numbered file of an export as an attachment, and refuses unknown, foreign, unready and expired ones", async () => {
		const { app, dataExports, storage, clock } = setup();
		const bytesOf = (text: string) =>
			new TextEncoder().encode(text).buffer as ArrayBuffer;
		await storage.put(
			"tenant-exports/tenant-a/ex-1.json",
			bytesOf(
				JSON.stringify({
					tenantId: "tenant-a",
					requestedAtIso: "2026-12-28T00:00:00.000Z",
					tables: {},
					files: [
						{ index: 0, key: "recordings/a.mp4" },
						{ index: 1, key: "recordings/a.jpg" },
					],
				}),
			),
			"application/json",
		);
		await storage.put("recordings/a.mp4", bytesOf("VIDEO-BYTES"), "video/mp4");
		await storage.put("recordings/a.jpg", bytesOf("JPEG-BYTES"), "image/jpeg");
		dataExports.exports.push({
			id: "ex-1",
			tenantId: "tenant-a",
			requestedByUserId: "u-1",
			status: "ready",
			objectKey: "tenant-exports/tenant-a/ex-1.json",
			requestedAtIso: "2026-12-28T00:00:00.000Z",
			expiresAtIso: "2027-01-04T00:00:00.000Z",
		});
		dataExports.exports.push({
			id: "ex-failed",
			tenantId: "tenant-a",
			requestedByUserId: "u-1",
			status: "failed",
			objectKey: null,
			requestedAtIso: "2026-12-28T00:00:00.000Z",
			expiresAtIso: null,
		});

		const second = await app.request("/api/tenant/data-exports/ex-1/files/1", {
			headers: as(),
		});
		expect(second.status).toBe(200);
		expect(await second.text()).toBe("JPEG-BYTES");
		expect(second.headers.get("content-type")).toBe("image/jpeg");
		expect(second.headers.get("content-length")).toBe("10");
		expect(second.headers.get("content-disposition")).toContain("attachment");

		for (const path of [
			"/api/tenant/data-exports/ex-1/files/2",
			"/api/tenant/data-exports/ex-1/files/-1",
			"/api/tenant/data-exports/ex-1/files/1.5",
			"/api/tenant/data-exports/ex-1/files/abc",
			"/api/tenant/data-exports/missing/files/0",
		])
			expect((await app.request(path, { headers: as() })).status).toBe(404);
		expect(
			(
				await app.request("/api/tenant/data-exports/ex-1/files/1", {
					headers: as("u-9", "tenant-b"),
				})
			).status,
		).toBe(404);
		expect(
			(
				await app.request("/api/tenant/data-exports/ex-failed/files/0", {
					headers: as(),
				})
			).status,
		).toBe(409);

		clock.set("2027-01-04T00:00:00.000Z");
		const expired = await app.request("/api/tenant/data-exports/ex-1/files/1", {
			headers: as(),
		});
		expect(expired.status).toBe(410);
	});
});

describe("GET /api/tenant/data-exports/:id/files", () => {
	const bytesOf = (text: string) =>
		new TextEncoder().encode(text).buffer as ArrayBuffer;

	const setupReadyExport = async () => {
		const fixture = setup();
		const { dataExports, storage } = fixture;
		await storage.put(
			"tenant-exports/tenant-a/ex-1.json",
			bytesOf(
				JSON.stringify({
					tenantId: "tenant-a",
					requestedAtIso: "2026-12-28T00:00:00.000Z",
					tables: {},
					files: [
						{ index: 0, key: "recordings/a.mp4" },
						{ index: 1, key: "recordings/a.jpg" },
					],
				}),
			),
			"application/json",
		);
		await storage.put("recordings/a.mp4", bytesOf("VIDEO-BYTES"), "video/mp4");
		await storage.put("recordings/a.jpg", bytesOf("JPEG-BYTES"), "image/jpeg");
		dataExports.exports.push({
			id: "ex-1",
			tenantId: "tenant-a",
			requestedByUserId: "u-1",
			status: "ready",
			objectKey: "tenant-exports/tenant-a/ex-1.json",
			requestedAtIso: "2026-12-28T00:00:00.000Z",
			expiresAtIso: "2027-01-04T00:00:00.000Z",
		});
		dataExports.exports.push({
			id: "ex-failed",
			tenantId: "tenant-a",
			requestedByUserId: "u-1",
			status: "failed",
			objectKey: null,
			requestedAtIso: "2026-12-28T00:00:00.000Z",
			expiresAtIso: null,
		});
		return fixture;
	};

	it("lists each file of the export with its index, download name and size in bytes", async () => {
		const { app } = await setupReadyExport();
		const response = await app.request("/api/tenant/data-exports/ex-1/files", {
			headers: as(),
		});
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			items: [
				{
					index: 0,
					name: "tenant-export-ex-1-file-0",
					sizeBytes: 11,
				},
				{
					index: 1,
					name: "tenant-export-ex-1-file-1",
					sizeBytes: 10,
				},
			],
		});
	});

	it("returns 401 without a user and 403 without the exportTenantData permission", async () => {
		const { app } = await setupReadyExport();
		expect(
			(await app.request("/api/tenant/data-exports/ex-1/files")).status,
		).toBe(401);
		const denied = await app.request("/api/tenant/data-exports/ex-1/files", {
			headers: { "x-test-user": "u-1", "x-test-allowed": "0" },
		});
		expect(denied.status).toBe(403);
	});

	it("answers 404 for another tenant's export id exactly as for a missing one", async () => {
		const { app } = await setupReadyExport();
		const foreign = await app.request("/api/tenant/data-exports/ex-1/files", {
			headers: as("u-9", "tenant-b"),
		});
		const missing = await app.request(
			"/api/tenant/data-exports/missing/files",
			{ headers: as() },
		);
		expect(foreign.status).toBe(404);
		expect(missing.status).toBe(404);
		expect(await foreign.json()).toEqual(await missing.json());
	});

	it("answers 409 for an export that is not ready and 410 once it has expired", async () => {
		const { app, clock } = await setupReadyExport();
		const unfinished = await app.request(
			"/api/tenant/data-exports/ex-failed/files",
			{ headers: as() },
		);
		expect(unfinished.status).toBe(409);
		expect(await unfinished.json()).toEqual({
			error: { code: "exportNotReady" },
		});
		clock.set("2027-01-04T00:00:00.000Z");
		const expired = await app.request("/api/tenant/data-exports/ex-1/files", {
			headers: as(),
		});
		expect(expired.status).toBe(410);
		expect(await expired.json()).toEqual({ error: { code: "exportExpired" } });
	});
});
