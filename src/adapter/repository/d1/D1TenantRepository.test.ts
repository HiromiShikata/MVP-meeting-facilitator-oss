import { describe, expect, it } from "vitest";
import { D1TenantRepository } from "./D1TenantRepository";
import { FakeD1Database } from "./fakeD1";

describe("D1TenantRepository", () => {
	it("maps tenants and scopes slug lookup to the tenant row", async () => {
		const db = new FakeD1Database({
			tenants: [
				{ id: "tenant-a", slug: "a", company_name: "A Co", status: "active" },
				{ id: "tenant-b", slug: "b", company_name: "B Co", status: "stopped" },
			],
		});
		const repository = new D1TenantRepository(db);
		await expect(repository.findBySlug("b")).resolves.toEqual({
			id: "tenant-b",
			slug: "b",
			companyName: "B Co",
			mailDomain: null,
			status: "stopped",
		});
		const call = db.calls.at(-1) ?? { sql: "", args: [] };
		expect(call.sql).toMatch(/tenant_id/i);
		expect(call.args).toContain("tenant-b");
	});

	it("persists a tenant mail domain and preserves an explicit null", async () => {
		const db = new FakeD1Database({
			tenants: [
				{
					id: "tenant-mail",
					slug: "mail",
					company_name: "架空商事株式会社",
					mail_domain: "kakuu.example",
					retention_days: null,
					status: "active",
				},
				{
					id: "tenant-null",
					slug: "null",
					company_name: "架空商事株式会社",
					mail_domain: null,
					retention_days: null,
					status: "active",
				},
			],
		});
		const repository = new D1TenantRepository(db);
		const tenant = {
			id: "tenant-mail",
			slug: "mail",
			companyName: "架空商事株式会社",
			mailDomain: "kakuu.example",
			retentionDays: null,
			status: "active" as const,
		};
		await repository.save(tenant as never);
		expect(db.calls.at(-1)?.sql).toContain("mail_domain");
		expect(await repository.findBySlug("mail")).toEqual(tenant);
		const nullDomainTenant = {
			...tenant,
			id: "tenant-null",
			slug: "null",
			mailDomain: null,
		};
		expect(await repository.findBySlug("null")).toEqual(nullDomainTenant);
	});
});
