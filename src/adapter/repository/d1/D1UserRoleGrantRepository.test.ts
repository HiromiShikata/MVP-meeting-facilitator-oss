import { describe, expect, it } from "vitest";
import { D1UserRoleGrantRepository } from "./D1UserRoleGrantRepository";
import { FakeD1Database } from "./fakeD1";

describe("D1UserRoleGrantRepository", () => {
	it("maps grants and binds the tenant when listing a user", async () => {
		const db = new FakeD1Database({
			user_role_grants: [
				{
					user_id: "u-a",
					tenant_id: "tenant-a",
					role_id: "role-a",
					viewable_organization_ids_json: '["org-a"]',
					include_children: 1,
				},
				{
					user_id: "u-b",
					tenant_id: "tenant-b",
					role_id: "role-b",
					viewable_organization_ids_json: "[]",
					include_children: 0,
				},
			],
		});
		const repository = new D1UserRoleGrantRepository(db);
		await expect(repository.listByUser("u-b")).resolves.toEqual([
			{
				userId: "u-b",
				roleId: "role-b",
				viewableOrganizationIds: [],
				includeChildren: false,
			},
		]);
		const call = db.calls.at(-1) ?? { sql: "", args: [] };
		expect(call.sql).toMatch(/tenant_id/i);
		expect(call.args).toContain("tenant-b");
	});
});
