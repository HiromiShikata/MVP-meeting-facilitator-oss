import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PERMISSION_KEYS } from "../../../domain/entity/Permission";

const migrationsDirectory = new URL("../../../../migrations/", import.meta.url);

const migrationFiles = readdirSync(migrationsDirectory)
	.filter((name) => name.endsWith(".sql"))
	.sort();

const applyMigrations = (database: DatabaseSync, upToAndIncluding: string) => {
	for (const name of migrationFiles) {
		if (name > upToAndIncluding) break;
		database.exec(readFileSync(new URL(name, migrationsDirectory), "utf8"));
	}
};

const rolePermissions = (database: DatabaseSync, roleId: string): string[] => {
	const row = database
		.prepare("SELECT permissions_json FROM roles WHERE id = ?")
		.get(roleId) as { permissions_json: string };
	return (JSON.parse(row.permissions_json) as string[]).slice().sort();
};

describe("migration 0013 owner permissions", () => {
	const paidSaasKeys = [
		"exportTenantData",
		"manageContract",
		"manageIdentityProvider",
		"viewAuditLog",
	];

	it.each([
		{
			label: "adds the four paid SaaS keys to an existing Owner role",
			fixed: "owner",
			before: ["viewMeetingRecords", "manageRoles"],
			expected: [...paidSaasKeys, "manageRoles", "viewMeetingRecords"].sort(),
		},
		{
			label: "keeps a Owner role that already has the four keys unchanged",
			fixed: "owner",
			before: [...PERMISSION_KEYS],
			expected: [...PERMISSION_KEYS].sort(),
		},
		{
			label: "does not change a role that is not the fixed Owner role",
			fixed: null,
			before: ["viewMeetingRecords"],
			expected: ["viewMeetingRecords"],
		},
	])("$label", ({ fixed, before, expected }) => {
		const database = new DatabaseSync(":memory:");
		try {
			applyMigrations(database, "0012_tenant_audit_logs_and_exports.sql");
			database
				.prepare(
					"INSERT INTO roles (id, tenant_id, name, fixed, permissions_json) VALUES ('role-under-test', 'tenant-a', 'Role', ?, ?)",
				)
				.run(fixed, JSON.stringify(before));
			database.exec(
				readFileSync(
					new URL("0013_owner_paid_saas_permissions.sql", migrationsDirectory),
					"utf8",
				),
			);
			expect(rolePermissions(database, "role-under-test")).toEqual(expected);
		} finally {
			database.close();
		}
	});
});
