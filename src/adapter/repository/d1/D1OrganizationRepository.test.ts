import { describe, expect, it } from "vitest";
import { D1OrganizationRepository } from "./D1OrganizationRepository";
import { FakeD1Database } from "./fakeD1";

describe("D1OrganizationRepository", () => {
	it("maps only the requested tenant's organizations", async () => {
		const db = new FakeD1Database({
			organizations: [
				{ id: "org-a", tenant_id: "tenant-a", name: "A", parent_id: null },
				{
					id: "org-b",
					tenant_id: "tenant-b",
					name: "B",
					parent_id: "org-root",
				},
			],
		});
		const repository = new D1OrganizationRepository(db);
		await expect(repository.listByTenant("tenant-b")).resolves.toEqual([
			{ id: "org-b", tenantId: "tenant-b", name: "B", parentId: "org-root" },
		]);
		const call = db.calls.at(-1) ?? { sql: "", args: [] };
		expect(call.sql).toMatch(/tenant_id/i);
		expect(call.args).toContain("tenant-b");
	});
});
