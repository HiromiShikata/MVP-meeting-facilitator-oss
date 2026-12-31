import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	bookmarkOf,
	rollbackTables,
	rowCountSql,
} from "./record-production-rollback-point.mjs";

const root = join(__dirname, "..");

describe("rollbackTables", () => {
	it("names every table that migrations 0009, 0013, 0015 and 0018 touch", () => {
		expect([...rollbackTables].sort()).toEqual(
			["meeting_facilitators", "roles", "tenant_audit_logs", "users"].sort(),
		);
	});
});

describe("rowCountSql", () => {
	it("counts each table in one read-only query", () => {
		const sql = rowCountSql(["users", "roles"]);
		expect(sql).toBe(
			"SELECT 'users' AS table_name, COUNT(*) AS row_count FROM users UNION ALL SELECT 'roles' AS table_name, COUNT(*) AS row_count FROM roles",
		);
		expect(sql.toUpperCase()).not.toMatch(
			/\b(INSERT|UPDATE|DELETE|DROP|ALTER)\b/,
		);
	});
});

describe("bookmarkOf", () => {
	it("returns the bookmark printed by time-travel info", () => {
		expect(
			bookmarkOf(
				"Bookmark: 00000012-00000003-00004f2a-0a1b2c3d4e5f60718293a4b5c6d7e8f9\n",
			),
		).toBe("00000012-00000003-00004f2a-0a1b2c3d4e5f60718293a4b5c6d7e8f9");
	});
	it("fails closed when no bookmark is printed", () => {
		expect(() => bookmarkOf("no restore point available\n")).toThrow(
			"rollbackBookmarkMissing",
		);
	});
});

describe("deploy workflow", () => {
	const workflow = readFileSync(
		join(root, ".github/workflows/deploy.yml"),
		"utf8",
	);
	it("records the rollback point only for production, before the migrations", () => {
		const record = workflow.indexOf("record-production-rollback-point.mjs");
		const migrate = workflow.indexOf("wrangler d1 migrations apply");
		expect(record).toBeGreaterThan(-1);
		expect(record).toBeLessThan(migrate);
		const stepStart = workflow.lastIndexOf("- if:", record);
		expect(workflow.slice(stepStart, record)).toContain(
			"inputs.target == 'production'",
		);
	});
});
