import { describe, expect, it } from "vitest";
import { D1UserRepository } from "./D1UserRepository";
import { FakeD1Database } from "./fakeD1";

describe("D1UserRepository", () => {
	it("maps a row to a User and scopes tenant queries", async () => {
		const db = new FakeD1Database({
			users: [
				{
					id: "u-a",
					tenant_id: "tenant-a",
					name: "A",
					email: "aoyama.hanako@platform.example",
					organization_id: null,
					status: "active",
					password_hash: "hash:a",
				},
				{
					id: "u-b",
					tenant_id: "tenant-b",
					name: "B",
					email: "shiraishi.misaki@kakuu.example",
					organization_id: "org-b",
					status: "active",
					password_hash: null,
				},
			],
		});
		const repository = new D1UserRepository(db);
		await expect(
			repository.findByTenantAndEmail(
				"tenant-b",
				"shiraishi.misaki@kakuu.example",
			),
		).resolves.toEqual({
			id: "u-b",
			tenantId: "tenant-b",
			name: "B",
			email: "shiraishi.misaki@kakuu.example",
			organizationId: "org-b",
			status: "active",
			passwordHash: null,
		});
		const call = db.calls.at(-1) ?? { sql: "", args: [] };
		expect(call.sql).toMatch(/tenant_id/i);
		expect(call.args).toContain("tenant-b");
		await expect(
			repository.findAllByEmail("aoyama.hanako@platform.example"),
		).resolves.toHaveLength(1);
		const emailCall = db.calls.at(-1) ?? { sql: "", args: [] };
		expect(emailCall.sql).toMatch(/email/i);
		expect(emailCall.args).toContain("aoyama.hanako@platform.example");
		await expect(repository.listByTenant("tenant-b")).resolves.toEqual([
			{
				id: "u-b",
				tenantId: "tenant-b",
				name: "B",
				email: "shiraishi.misaki@kakuu.example",
				organizationId: "org-b",
				status: "active",
				passwordHash: null,
			},
		]);
		expect(await repository.findById("u-a")).toEqual({
			id: "u-a",
			tenantId: "tenant-a",
			name: "A",
			email: "aoyama.hanako@platform.example",
			organizationId: null,
			status: "active",
			passwordHash: "hash:a",
		});
	});
});
