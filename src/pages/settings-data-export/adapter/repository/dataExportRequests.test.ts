import { afterEach, describe, expect, it, vi } from "vitest";
import type { TenantContract } from "../../../../domain/entity/TenantContract";
import {
	InMemoryObjectStorage,
	InMemoryTenantAuditLogRepository,
	InMemoryTenantData,
	InMemoryTenantDataExportRepository,
} from "../../../../domain/usecase/testDoubles";
import { InMemoryTenantContractRepository } from "../../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import {
	login,
	makeApp,
	request,
	root,
	aoyama,
	tenant,
} from "../../../../adapter/endpoint/rest/testApp";
import {
	dataExportDownloadHref,
	listDataExportFiles,
	listDataExports,
	requestDataExport,
} from "./dataExportRequests";

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("dataExportRequests", () => {
	it("lists exports with GET /api/tenant/data-exports", async () => {
		const fetchMock = vi.fn(
			async () =>
				new Response(JSON.stringify({ items: [] }), {
					status: 200,
					headers: { "content-type": "application/json" },
				}),
		);
		vi.stubGlobal("fetch", fetchMock);
		await expect(listDataExports()).resolves.toEqual({ items: [] });
		expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/tenant/data-exports");
	});

	it("requests an export with POST and returns the created summary", async () => {
		const created = {
			id: "export-2",
			status: "ready",
			requestedAtIso: "2026-12-28T00:00:00Z",
			expiresAtIso: "2027-01-04T00:00:00Z",
		};
		const fetchMock = vi.fn(
			async () =>
				new Response(JSON.stringify(created), {
					status: 201,
					headers: { "content-type": "application/json" },
				}),
		);
		vi.stubGlobal("fetch", fetchMock);
		await expect(requestDataExport()).resolves.toEqual(created);
		expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/tenant/data-exports");
		expect(
			(fetchMock.mock.calls[0]?.[1] as RequestInit | undefined)?.method,
		).toBe("POST");
	});

	it("builds the download href from the export id", () => {
		expect(dataExportDownloadHref("export-1")).toBe(
			"/api/tenant/data-exports/export-1/download",
		);
		expect(dataExportDownloadHref("a/b")).toBe(
			"/api/tenant/data-exports/a%2Fb/download",
		);
	});

	it("reads the file list of an export created through the assembled application", async () => {
		const videoBytes = new TextEncoder().encode("VIDEO-BYTES")
			.buffer as ArrayBuffer;
		const storage = new InMemoryObjectStorage();
		await storage.put("recordings/a.mp4", videoBytes, "video/mp4");
		const exporterRole = {
			id: "role-exporter",
			tenantId: tenant.id,
			name: "Exporter",
			fixed: null,
			permissions: ["exportTenantData" as const],
		};
		const contract: TenantContract = {
			tenantId: tenant.id,
			planId: "standard",
			status: "active",
			currentPeriodStartIso: "2026-12-01T00:00:00.000Z",
			currentPeriodEndIso: "2027-01-01T00:00:00.000Z",
			cancelRequestedAtIso: null,
			deletionScheduledAtIso: null,
			stripeCustomerId: null,
			stripeSubscriptionId: null,
			lastStripeEventAtIso: null,
		};
		const app = makeApp(
			{
				users: [aoyama],
				roles: [exporterRole],
				grants: [
					{
						userId: aoyama.id,
						roleId: exporterRole.id,
						organizations: [{ organizationId: root.id, includeChildren: true }],
					},
				],
			},
			{
				extra: {
					identity: {},
					accountSecurity: {},
					operatorErrors: {},
					paidSignUp: { signUp: {}, billing: {} },
					audit: {
						auditLogs: new InMemoryTenantAuditLogRepository(),
						dataExports: new InMemoryTenantDataExportRepository(),
						tenantData: new InMemoryTenantData({
							tenants: [{ id: tenant.id }],
							meeting_recordings: [
								{
									id: "rec-1",
									tenant_id: tenant.id,
									object_key: "recordings/a.mp4",
								},
							],
						}),
						objectStorage: storage,
						newId: () => "export-1",
					},
					contracts: new InMemoryTenantContractRepository([contract]),
					usages: {},
					plans: [],
				} as never,
			},
		);
		const { cookie } = await login(app);
		vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
			const headers = new Headers(init?.headers);
			headers.set("cookie", cookie);
			return request(app, String(input), { ...init, headers });
		});
		const created = await requestDataExport();
		expect(created.status).toBe("ready");
		await expect(listDataExportFiles(created.id)).resolves.toEqual({
			items: [
				{ index: 0, name: "tenant-export-export-1-file-0", sizeBytes: 11 },
			],
		});
	});
});
