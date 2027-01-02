import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
	exportedTenantTables,
	NON_TENANT_TABLES,
	TENANT_LINKED_TABLES,
	TENANT_OWNED_TABLES,
	TENANT_STORED_OBJECT_COLUMNS,
} from "./TenantDataTable";

const schemaTables = (): Record<string, string[]> => {
	const database = new DatabaseSync(":memory:");
	try {
		for (const file of readdirSync(resolve(process.cwd(), "migrations"))
			.filter((name) => name.endsWith(".sql"))
			.sort())
			database.exec(
				readFileSync(resolve(process.cwd(), "migrations", file), "utf8"),
			);
		const tables = database
			.prepare(
				"SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%' ORDER BY name",
			)
			.all() as Array<{ name: string }>;
		return Object.fromEntries(
			tables.map(({ name }) => [
				name,
				(
					database.prepare(`PRAGMA table_info(${name})`).all() as Array<{
						name: string;
					}>
				).map((column) => column.name),
			]),
		);
	} finally {
		database.close();
	}
};

describe("tenant data table classification", () => {
	it("classifies every table in the schema exactly once", () => {
		const schema = schemaTables();
		const classified = [
			...TENANT_OWNED_TABLES.map((entry) => entry.table),
			...TENANT_LINKED_TABLES.map((entry) => entry.table),
			...NON_TENANT_TABLES.map((entry) => entry.table),
		].sort();
		expect(new Set(classified).size).toBe(classified.length);
		expect(classified).toEqual(Object.keys(schema).sort());
	});

	it("finds each owner column and each link in the schema", () => {
		const schema = schemaTables();
		for (const entry of TENANT_OWNED_TABLES)
			expect(schema[entry.table]).toContain(entry.ownerColumn);
		for (const entry of TENANT_LINKED_TABLES) {
			expect(schema[entry.table]).toContain(entry.link.column);
			expect(schema[entry.link.parentTable]).toContain(entry.link.parentColumn);
		}
	});

	it("hides every secret-looking column of an exported table", () => {
		const schema = schemaTables();
		const entries = [...TENANT_OWNED_TABLES, ...TENANT_LINKED_TABLES];
		for (const entry of entries) {
			const hidden = entry.exported
				? entry.exportExcludedColumns
				: (schema[entry.table] ?? []);
			for (const column of schema[entry.table] ?? [])
				if (/hash|token|password|secret|encrypt/i.test(column))
					expect(hidden, `${entry.table}.${column}`).toContain(column);
		}
	});

	it("names only existing columns for excluded and stored object columns", () => {
		const schema = schemaTables();
		for (const entry of [...TENANT_OWNED_TABLES, ...TENANT_LINKED_TABLES])
			for (const column of entry.exportExcludedColumns)
				expect(schema[entry.table]).toContain(column);
		for (const entry of TENANT_STORED_OBJECT_COLUMNS)
			for (const column of entry.columns)
				expect(schema[entry.table]).toContain(column);
	});

	it("never exports the sessions table", () => {
		const sessions = TENANT_OWNED_TABLES.find(
			(entry) => entry.table === "sessions",
		);
		expect(sessions?.exported).toBe(false);
	});

	it("gives every table that is not exported an explicit reason, and every table outside tenant data one too", () => {
		const notExported = [
			...TENANT_OWNED_TABLES,
			...TENANT_LINKED_TABLES,
		].filter((entry) => !entry.exported);
		for (const entry of notExported)
			expect(entry.reason, entry.table).toEqual(expect.any(String));
		for (const entry of NON_TENANT_TABLES)
			expect(entry.reason, entry.table).toEqual(expect.any(String));
	});

	it("classifies every table with a tenant_id column as tenant data", () => {
		const schema = schemaTables();
		const owned = new Set(TENANT_OWNED_TABLES.map((entry) => entry.table));
		const linked = new Set(TENANT_LINKED_TABLES.map((entry) => entry.table));
		for (const [table, columns] of Object.entries(schema))
			if (columns.includes("tenant_id"))
				expect(owned.has(table), table).toBe(true);
		for (const entry of TENANT_LINKED_TABLES)
			expect(linked.has(entry.table), entry.table).toBe(true);
	});

	it("declares that the tenant purge and the daily run delete the sign-up verification rows", () => {
		const entry = NON_TENANT_TABLES.find(
			(item) => item.table === "user_email_verifications",
		);
		expect(entry?.purgedBy).toEqual([
			"TenantDataPurge",
			"UserEmailVerificationPurge",
		]);
	});

	it("exports the meeting stop requests of a tenant", () => {
		expect(exportedTenantTables().map((entry) => entry.table)).toContain(
			"meeting_stop_requests",
		);
	});

	it("hides backup codes, recovery values and sign-in secrets of an exported table", () => {
		const schema = schemaTables();
		const entries = [...TENANT_OWNED_TABLES, ...TENANT_LINKED_TABLES].filter(
			(entry) => entry.exported,
		);
		for (const entry of entries)
			for (const column of schema[entry.table] ?? [])
				if (
					/backup|recovery|otp|salt|cookie|verifier|nonce|credential/i.test(
						column,
					)
				)
					expect(
						entry.exportExcludedColumns,
						`${entry.table}.${column}`,
					).toContain(column);
	});
});

describe("tenant meeting minute reservations classification", () => {
	it("classifies the reservation table as tenant-owned by tenant_id", () => {
		expect(TENANT_OWNED_TABLES).toContainEqual(
			expect.objectContaining({
				table: "tenant_meeting_minute_reservations",
				ownerColumn: "tenant_id",
			}),
		);
	});
});
