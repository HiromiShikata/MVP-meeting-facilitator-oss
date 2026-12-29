import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";
import { D1UserRepository } from "./D1UserRepository";

const migrationsDirectory = new URL("../../../../migrations/", import.meta.url);
const migrationFiles = readdirSync(migrationsDirectory)
	.filter((file) => file.endsWith(".sql"))
	.sort();
const migrationFile = migrationFiles.find((file) => file.startsWith("0016_"));

const sqliteAsD1 = (database: DatabaseSync): D1RepositoryDatabase => ({
	prepare(query) {
		const statement = database.prepare(query);
		const statementWith = (values: unknown[]) => ({
			bind: (...next: unknown[]) => statementWith(next),
			all: async <T = Record<string, unknown>>() => ({
				results: statement.all(...values) as T[],
			}),
			first: async <T = Record<string, unknown>>() =>
				(statement.get(...values) as T | undefined) ?? null,
			run: async () => statement.run(...values),
		});
		return statementWith([]);
	},
});

const legacyDatabase = () => {
	const database = new DatabaseSync(":memory:");
	for (const file of migrationFiles.filter((name) => !name.startsWith("0016_")))
		database.exec(readFileSync(new URL(file, migrationsDirectory), "utf8"));
	database.exec(`
		INSERT INTO tenants (id, company_name, slug, status, created_at) VALUES
			('tenant-one', 'One', 'one', 'active', '2026-01-01T00:00:00.000Z'),
			('tenant-two', 'Two', 'two', 'active', '2026-01-01T00:00:00.000Z');
		INSERT INTO users (id, tenant_id, name, email, password_hash, status, organization_id, created_at) VALUES
			('user-upper', 'tenant-one', 'Upper', 'Upper@Example.com', NULL, 'active', NULL, '2026-01-01T00:00:00.000Z'),
			('user-lower', 'tenant-one', 'Lower', 'lower@example.com', NULL, 'active', NULL, '2026-01-01T00:00:00.000Z'),
			('user-other-one', 'tenant-one', 'Other', 'Other@Example.com', NULL, 'active', NULL, '2026-01-01T00:00:00.000Z'),
			('user-other-two', 'tenant-two', 'Other', 'other@example.com', NULL, 'active', NULL, '2026-01-01T00:00:00.000Z'),
			('user-dup-upper', 'tenant-two', 'Dup', 'Dup@Example.com', NULL, 'active', NULL, '2026-01-01T00:00:00.000Z'),
			('user-dup-lower', 'tenant-two', 'Dup', 'dup@example.com', NULL, 'active', NULL, '2026-01-01T00:00:00.000Z');
	`);
	return database;
};

describe("D1UserRepository email lookups ignore case and surrounding spaces", () => {
	it.each([
		{
			label: "upper-case input for a lower-case row",
			tenantId: "tenant-one",
			email: "LOWER@EXAMPLE.COM",
			expectedId: "user-lower",
		},
		{
			label: "padded input for a legacy upper-case row",
			tenantId: "tenant-one",
			email: "  upper@example.com ",
			expectedId: "user-upper",
		},
		{
			label: "exact legacy upper-case input",
			tenantId: "tenant-one",
			email: "Upper@Example.com",
			expectedId: "user-upper",
		},
		{
			label: "address registered in another tenant is not returned",
			tenantId: "tenant-two",
			email: "upper@example.com",
			expectedId: null,
		},
	])(
		"findByTenantAndEmail finds the account for $label",
		async ({ tenantId, email, expectedId }) => {
			const repository = new D1UserRepository(sqliteAsD1(legacyDatabase()));
			const user = await repository.findByTenantAndEmail(tenantId, email);
			expect(user?.id ?? null).toBe(expectedId);
		},
	);

	it.each([
		{
			label: "upper-case input",
			email: "OTHER@example.com",
			expectedIds: ["user-other-one", "user-other-two"],
		},
		{
			label: "lower-case input for a legacy upper-case row",
			email: "upper@example.com",
			expectedIds: ["user-upper"],
		},
	])(
		"findAllByEmail returns every tenant account for $label",
		async ({ email, expectedIds }) => {
			const repository = new D1UserRepository(sqliteAsD1(legacyDatabase()));
			const users = await repository.findAllByEmail(email);
			expect(users.map((user) => user.id).sort()).toEqual(expectedIds);
		},
	);

	it("refuses an address that two accounts of one tenant share in different case", async () => {
		const repository = new D1UserRepository(sqliteAsD1(legacyDatabase()));
		await expect(
			repository.findByTenantAndEmail("tenant-two", "dup@example.com"),
		).rejects.toThrow("ambiguousUserEmail");
		await expect(repository.findAllByEmail("DUP@example.com")).rejects.toThrow(
			"ambiguousUserEmail",
		);
	});

	it("keeps the legacy row case-insensitively reachable and leaves the colliding rows as they are once the migration runs", async () => {
		expect(migrationFile).toBeDefined();
		const database = legacyDatabase();
		database.exec(
			readFileSync(
				new URL(migrationFile as string, migrationsDirectory),
				"utf8",
			),
		);
		const stored = database
			.prepare("SELECT id, email FROM users ORDER BY id")
			.all()
			.map((row) => [row.id, row.email]);
		expect(stored).toEqual([
			["user-dup-lower", "dup@example.com"],
			["user-dup-upper", "Dup@Example.com"],
			["user-lower", "lower@example.com"],
			["user-other-one", "other@example.com"],
			["user-other-two", "other@example.com"],
			["user-upper", "upper@example.com"],
		]);
		const repository = new D1UserRepository(sqliteAsD1(database));
		await expect(
			repository.findAllByEmail("other@example.com"),
		).resolves.toHaveLength(2);
		await expect(
			repository.findByTenantAndEmail("tenant-two", "dup@example.com"),
		).rejects.toThrow("ambiguousUserEmail");
	});
});
