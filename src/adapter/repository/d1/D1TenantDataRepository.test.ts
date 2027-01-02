import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createNodeSqliteDatabase } from "./nodeSqliteDatabase";
import { D1TenantDataRepository } from "./D1TenantDataRepository";

const createDatabase = () => {
	const database = new DatabaseSync(":memory:");
	for (const migration of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((file) => file.endsWith(".sql"))
		.sort())
		database.exec(
			readFileSync(resolve(process.cwd(), "migrations", migration), "utf8"),
		);
	return { raw: database, db: createNodeSqliteDatabase(database) };
};

const CREATED_AT = "2026-01-01T00:00:00.000Z";

const insertTenant = (raw: DatabaseSync, tenantId: string) =>
	raw
		.prepare(
			"INSERT INTO tenants (id, company_name, slug, status, created_at) VALUES (?, ?, ?, 'active', ?)",
		)
		.run(tenantId, tenantId, tenantId, CREATED_AT);

const insertUser = (
	raw: DatabaseSync,
	id: string,
	tenantId: string,
	email: string,
) =>
	raw
		.prepare(
			"INSERT INTO users (id, tenant_id, name, email, status, created_at) VALUES (?, ?, 'user', ?, 'active', ?)",
		)
		.run(id, tenantId, email, CREATED_AT);

const emailsOf = (count: number, domain: string) =>
	Array.from({ length: count }, (_, index) => `user${index}@${domain}`);

describe("D1TenantDataRepository user email lookups", () => {
	it("lists each distinct lowercase email of a tenant once, beyond one IN-list statement", async () => {
		const { raw, db } = createDatabase();
		insertTenant(raw, "tenant-a");
		const emails = emailsOf(150, "example.test");
		for (const [index, email] of emails.entries()) {
			insertUser(raw, `a-${index}`, "tenant-a", email.toUpperCase());
			insertUser(raw, `a-dup-${index}`, "tenant-a", email);
		}
		insertTenant(raw, "tenant-b");
		insertUser(raw, "b-0", "tenant-b", emails[0] ?? "");

		const repository = new D1TenantDataRepository(db);

		expect((await repository.listUserEmails("tenant-a")).sort()).toEqual(
			[...emails].sort(),
		);
	});

	it("finds the emails held by other tenants across more than one IN-list statement, ignoring letter case", async () => {
		const { raw, db } = createDatabase();
		insertTenant(raw, "tenant-a");
		const emails = emailsOf(150, "example.test");
		for (const [index, email] of emails.entries())
			insertUser(raw, `a-${index}`, "tenant-a", email);
		insertTenant(raw, "tenant-b");
		const sharedWithOther = emails.slice(0, 120);
		for (const [index, email] of sharedWithOther.entries())
			insertUser(raw, `b-${index}`, "tenant-b", email.toUpperCase());
		for (const [index, email] of emailsOf(10, "other.test").entries())
			insertUser(raw, `b-only-${index}`, "tenant-b", email);

		const repository = new D1TenantDataRepository(db);
		const ownEmails = await repository.listUserEmails("tenant-a");

		expect(
			(
				await repository.listUserEmailsOfOtherTenants("tenant-a", ownEmails)
			).sort(),
		).toEqual([...sharedWithOther].sort());
	});
});
