import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PERMISSION_KEYS } from "../../../domain/entity/Permission";
import type { TenantSignUpRecords } from "../../../domain/usecase/adapter-interface/repository/TenantSignUpWriter";
import { TenantDefaultFacilitatorsBuild } from "../../../domain/usecase/TenantDefaultFacilitatorsBuild";
import { D1TenantSignUpWriter } from "./D1TenantSignUpWriter";
import type {
	D1RepositoryDatabase,
	D1RepositoryStatement,
} from "./D1RepositoryDatabase";

class SqliteBatchDatabase implements D1RepositoryDatabase {
	constructor(private readonly database: DatabaseSync) {}

	prepare(query: string): D1RepositoryStatement {
		return this.statement(query, []);
	}

	async batch(statements: D1RepositoryStatement[]) {
		this.database.exec("BEGIN");
		try {
			for (const statement of statements) await statement.run();
			this.database.exec("COMMIT");
		} catch (error) {
			this.database.exec("ROLLBACK");
			throw error;
		}
		return [];
	}

	private statement(query: string, values: unknown[]): D1RepositoryStatement {
		const database = this.database;
		const sqlValues = values as SQLInputValue[];
		return {
			bind: (...next: unknown[]) => this.statement(query, next),
			all: async <T = Record<string, unknown>>() => ({
				results: database.prepare(query).all(...sqlValues) as T[],
			}),
			first: async <T = Record<string, unknown>>() =>
				(database.prepare(query).get(...sqlValues) ?? null) as T | null,
			run: async () => {
				database.prepare(query).run(...sqlValues);
				return { success: true };
			},
		};
	}
}

const migratedDatabase = () => {
	const database = new DatabaseSync(":memory:");
	const directory = resolve(__dirname, "../../../../migrations");
	for (const file of readdirSync(directory)
		.filter((name) => name.endsWith(".sql"))
		.sort())
		database.exec(readFileSync(resolve(directory, file), "utf8"));
	return database;
};

const recordsFor = (tenantId: string, userId: string): TenantSignUpRecords => {
	const organizationId = `organization-root-${tenantId}`;
	const roleId = `role-owner-${tenantId}`;
	return {
		tenant: {
			id: tenantId,
			slug: "new-co",
			companyName: "新しい会社",
			mailDomain: "example.com",
			retentionDays: null,
			status: "active",
		},
		organization: {
			id: organizationId,
			tenantId,
			name: "新しい会社",
			parentId: null,
		},
		facilitators: TenantDefaultFacilitatorsBuild({
			tenantId,
			slug: "new-co",
			companyName: "新しい会社",
			neutral: true,
		}),
		ownerRole: {
			id: roleId,
			tenantId,
			name: "Owner",
			fixed: "owner",
			permissions: [...PERMISSION_KEYS],
		},
		user: {
			id: userId,
			tenantId,
			name: "青山 花子",
			email: "owner@example.com",
			organizationId: null,
			status: "active",
			passwordHash: "hash-of-the-password",
		},
		userRoleGrant: {
			userId,
			roleId,
			viewableOrganizationIds: [organizationId],
			includeChildren: true,
		},
		agreements: [
			{
				userId,
				termsDocumentVersionId: "terms-of-service-2",
				agreedAtIso: "2026-01-01T00:05:00.000Z",
			},
		],
	};
};

const tenantScopedTables = [
	["tenants", "id"],
	["organizations", "tenant_id"],
	["roles", "tenant_id"],
	["meeting_facilitators", "tenant_id"],
	["users", "tenant_id"],
	["user_role_grants", "tenant_id"],
] as const;

const countRows = (
	database: DatabaseSync,
	[table, column]: (typeof tenantScopedTables)[number],
	tenantId: string,
) =>
	(
		database
			.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column} = ?`)
			.get(tenantId) as { n: number }
	).n;

describe("D1TenantSignUpWriter", () => {
	it("writes the tenant, organization, facilitators, owner role, user, grant and agreement in one batch", async () => {
		const database = migratedDatabase();
		const writer = new D1TenantSignUpWriter(new SqliteBatchDatabase(database));
		await writer.write(recordsFor("tenant-new", "user-new"));
		for (const table of tenantScopedTables)
			expect(countRows(database, table, "tenant-new")).toBeGreaterThan(0);
		expect(
			database
				.prepare(
					"SELECT COUNT(*) AS n FROM user_terms_document_versions WHERE user_id = ?",
				)
				.get("user-new"),
		).toEqual({ n: 1 });
	});

	it("writes nothing when one statement of the batch fails", async () => {
		const database = migratedDatabase();
		database
			.prepare(
				"INSERT INTO organizations (id,tenant_id,name,parent_id) VALUES (?,?,?,?)",
			)
			.run("organization-root-tenant-new", "tenant-other", "別の会社", null);
		const writer = new D1TenantSignUpWriter(new SqliteBatchDatabase(database));
		await expect(
			writer.write(recordsFor("tenant-new", "user-new")),
		).rejects.toThrow();
		for (const table of tenantScopedTables)
			expect(countRows(database, table, "tenant-new")).toBe(0);
	});

	it("removes every row of the tenant and the user when the contract start is rolled back", async () => {
		const database = migratedDatabase();
		const writer = new D1TenantSignUpWriter(new SqliteBatchDatabase(database));
		await writer.write(recordsFor("tenant-new", "user-new"));
		await writer.remove("tenant-new", "user-new");
		for (const table of tenantScopedTables)
			expect(countRows(database, table, "tenant-new")).toBe(0);
		expect(
			database
				.prepare(
					"SELECT COUNT(*) AS n FROM user_terms_document_versions WHERE user_id = ?",
				)
				.get("user-new"),
		).toEqual({ n: 0 });
	});
});
