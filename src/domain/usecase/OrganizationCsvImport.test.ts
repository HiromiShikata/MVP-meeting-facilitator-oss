import { describe, expect, it } from "vitest";
import { OrganizationCsvImport } from "./OrganizationCsvImport";
import { InMemoryOrganizationRepository } from "./testing/inMemoryRepositories";
import type { Organization } from "../entity/Organization";

describe("OrganizationCsvImport", () => {
	it.each([
		["invalid header", "bad", 1],
		["missing parent", "組織名,親の組織名\nChild,Missing", 2],
		["cycle", "組織名,親の組織名\nA,B\nB,A", 2],
	])("returns all-or-nothing errors for %s", async (_label, csvText, line) => {
		const existing: Organization = {
			id: "old",
			tenantId: "t1",
			name: "Old",
			parentId: null,
		};
		const organizations = new InMemoryOrganizationRepository([existing]);
		const result = await OrganizationCsvImport(
			{ organizations },
			{ tenantId: "t1", csvText },
		);
		expect(result.ok).toBe(false);
		if (!result.ok)
			expect(result.errors.some((error) => error.line === line)).toBe(true);
		expect(await organizations.listByTenant("t1")).toEqual([existing]);
	});
	it("replaces only the selected tenant tree and resolves parents by name", async () => {
		const other: Organization = {
			id: "other",
			tenantId: "other",
			name: "Other",
			parentId: null,
		};
		const organizations = new InMemoryOrganizationRepository([other]);
		const result = await OrganizationCsvImport(
			{ organizations },
			{ tenantId: "t1", csvText: "組織名,親の組織名\nRoot,\nChild,Root" },
		);
		expect(result).toMatchObject({ ok: true, organizationCount: 2 });
		expect(await organizations.listByTenant("t1")).toHaveLength(2);
		expect(
			(await organizations.listByTenant("t1")).find(
				(row) => row.name === "Child",
			)?.parentId,
		).toBe(
			(await organizations.listByTenant("t1")).find(
				(row) => row.name === "Root",
			)?.id,
		);
		expect(await organizations.listByTenant("other")).toEqual([other]);
	});
});
