import { describe, expect, it } from "vitest";
import { TenantDataExportRequest } from "./TenantDataExportRequest";
import {
	FixedClock,
	InMemoryObjectStorage,
	InMemoryTenantData,
	InMemoryTenantDataExportRepository,
} from "./testDoubles";

const seededTables = () => ({
	tenants: [
		{ id: "tenant-a", company_name: "A" },
		{ id: "tenant-b", company_name: "B" },
	],
	users: [
		{
			id: "u-a",
			tenant_id: "tenant-a",
			email: "a@example.com",
			password_hash: "PH-SECRET",
		},
		{
			id: "u-b",
			tenant_id: "tenant-b",
			email: "b@example.com",
			password_hash: "PH-OTHER",
		},
	],
	invitations: [{ id: "i-a", tenant_id: "tenant-a", token_hash: "TH-SECRET" }],
	sessions: [
		{ token_hash: "SESSION-SECRET", user_id: "u-a", tenant_id: "tenant-a" },
	],
	meetings: [{ id: "m-a", tenant_id: "tenant-a", title: "Weekly" }],
	meeting_recordings: [
		{
			meeting_id: "m-a",
			tenant_id: "tenant-a",
			object_key: "recordings/m-a.mp4",
			thumbnail_key: "recordings/m-a.jpg",
			size_bytes: 10,
		},
		{
			meeting_id: "m-b",
			object_key: "recordings/m-b.mp4",
			thumbnail_key: null,
			size_bytes: 10,
			tenant_id: "tenant-b",
		},
	],
	meeting_minutes_revisions: [
		{ id: "r-a", meeting_id: "m-a", tenant_id: "tenant-a", content_json: "{}" },
	],
	meeting_transcript_lines: [
		{
			id: "t-a",
			meeting_id: "m-a",
			tenant_id: "tenant-a",
			text: "TRANSCRIPT-A",
		},
	],
});

describe("TenantDataExportRequest", () => {
	it("stores the tenant's rows without secrets or other tenants' data, and records the object", async () => {
		const storage = new InMemoryObjectStorage();
		const exports = new InMemoryTenantDataExportRepository();
		const clock = new FixedClock("2026-12-28T00:00:00.000Z");
		const dataExport = await TenantDataExportRequest(
			{
				tenantData: new InMemoryTenantData(seededTables()),
				dataExports: exports,
				objectStorage: storage,
				clock,
				newId: () => "export-1",
			},
			{ tenantId: "tenant-a", requestedByUserId: "u-a" },
		);
		expect(dataExport).toEqual({
			id: "export-1",
			tenantId: "tenant-a",
			requestedByUserId: "u-a",
			status: "ready",
			objectKey: "tenant-exports/tenant-a/export-1.json",
			requestedAtIso: "2026-12-28T00:00:00.000Z",
			expiresAtIso: "2027-01-04T00:00:00.000Z",
		});
		expect(exports.exports).toEqual([dataExport]);

		const stored = storage.objects.get("tenant-exports/tenant-a/export-1.json");
		const text = new TextDecoder().decode(stored?.bytes);
		expect(text).not.toContain("PH-SECRET");
		expect(text).not.toContain("TH-SECRET");
		expect(text).not.toContain("SESSION-SECRET");
		expect(text).not.toContain("PH-OTHER");
		expect(text).not.toContain("tenant-b");
		const body = JSON.parse(text) as {
			tables: Record<string, Array<Record<string, unknown>>>;
			files: Array<{ index: number; key: string }>;
		};
		expect(body.tables.users?.[0]).not.toHaveProperty("password_hash");
		expect(body.tables.invitations?.[0]).not.toHaveProperty("token_hash");
		expect(body.tables).not.toHaveProperty("sessions");
		expect(body.tables.meeting_minutes_revisions).toHaveLength(1);
		expect(body.tables.meeting_transcript_lines?.[0]?.text).toBe(
			"TRANSCRIPT-A",
		);
		expect(body.files).toEqual([
			{ index: 0, key: "recordings/m-a.mp4" },
			{ index: 1, key: "recordings/m-a.jpg" },
		]);
	});

	it("references recording files by key without reading them", async () => {
		const storage = new InMemoryObjectStorage();
		await TenantDataExportRequest(
			{
				tenantData: new InMemoryTenantData(seededTables()),
				dataExports: new InMemoryTenantDataExportRepository(),
				objectStorage: storage,
				clock: new FixedClock("2026-12-28T00:00:00.000Z"),
				newId: () => "export-2",
			},
			{ tenantId: "tenant-a", requestedByUserId: "u-a" },
		);
		expect(storage.getCalls).toEqual([]);
	});

	it("records a failed export and rethrows when storing the object fails", async () => {
		const exports = new InMemoryTenantDataExportRepository();
		const storage = new InMemoryObjectStorage();
		storage.put = async () => {
			throw new Error("r2 unavailable");
		};
		await expect(
			TenantDataExportRequest(
				{
					tenantData: new InMemoryTenantData(seededTables()),
					dataExports: exports,
					objectStorage: storage,
					clock: new FixedClock("2026-12-28T00:00:00.000Z"),
					newId: () => "export-3",
				},
				{ tenantId: "tenant-a", requestedByUserId: "u-a" },
			),
		).rejects.toThrow("r2 unavailable");
		expect(exports.exports).toEqual([
			expect.objectContaining({
				id: "export-3",
				status: "failed",
				objectKey: null,
				expiresAtIso: null,
			}),
		]);
	});
});
