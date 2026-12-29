import { describe, expect, it } from "vitest";
import { D1RoleRepository } from "./D1RoleRepository";
import { FakeD1Database } from "./fakeD1";

describe("D1RoleRepository", () => {
	it("maps permissions and excludes another tenant", async () => {
		const db = new FakeD1Database({
			roles: [
				{
					id: "role-a",
					tenant_id: "tenant-a",
					name: "Owner",
					fixed: "owner",
					permissions_json: '["inviteAndManageUsers"]',
				},
				{
					id: "role-b",
					tenant_id: "tenant-b",
					name: "Guest",
					fixed: null,
					permissions_json: "[]",
				},
			],
		});
		const repository = new D1RoleRepository(db);
		await expect(repository.listByTenant("tenant-b")).resolves.toEqual([
			{
				id: "role-b",
				tenantId: "tenant-b",
				name: "Guest",
				fixed: null,
				permissions: [],
			},
		]);
		const call = db.calls.at(-1) ?? { sql: "", args: [] };
		expect(call.sql).toMatch(/tenant_id/i);
		expect(call.args).toContain("tenant-b");
	});
});
