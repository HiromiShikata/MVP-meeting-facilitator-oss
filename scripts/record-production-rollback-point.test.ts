import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	bookmarkOf,
	existingTablesSql,
	mixedCaseEmailSql,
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

describe("existingTablesSql", () => {
	it("lists only the rollback tables that exist in sqlite_master", () => {
		const sql = existingTablesSql(["users", "roles"]);
		expect(sql).toContain("FROM sqlite_master WHERE type = 'table'");
		expect(sql).toContain("name IN ('users', 'roles')");
		expect(sql.toUpperCase()).not.toMatch(
			/\b(INSERT|UPDATE|DELETE|DROP|ALTER)\b/,
		);
	});
});

describe("mixedCaseEmailSql", () => {
	it("counts mixed-case addresses and those migration 0018 would change", () => {
		const sql = mixedCaseEmailSql();
		expect(sql).toContain("WHERE email <> lower(email)");
		expect(sql).toContain("NOT EXISTS");
		expect(sql).toContain("other.tenant_id = users.tenant_id");
	});
});

describe("bookmarkOf", () => {
	it("returns the bookmark from time-travel info --json", () => {
		expect(
			bookmarkOf(
				'{ "bookmark": "00000012-00000003-00004f2a-0a1b2c3d4e5f60718293a4b5c6d7e8f9" }',
			),
		).toBe("00000012-00000003-00004f2a-0a1b2c3d4e5f60718293a4b5c6d7e8f9");
	});
	it("fails closed when no bookmark is returned", () => {
		expect(() => bookmarkOf('{ "restore": "none" }')).toThrow(
			"rollbackBookmarkMissing",
		);
	});
	it("fails closed on text that is not JSON", () => {
		expect(() => bookmarkOf("Bookmark: 0000\n")).toThrow();
	});
});

describe("deploy workflow", () => {
	const workflow = readFileSync(
		join(root, ".github/workflows/deploy.yml"),
		"utf8",
	);
	it("records the rollback point only for production, before the migrations", () => {
		const jobStart = workflow.indexOf("\n  deploy-production:\n");
		expect(jobStart).toBeGreaterThan(-1);
		const job = workflow.slice(jobStart);
		const header = job.slice(0, job.indexOf("steps:"));
		expect(header).toContain("if: inputs.target == 'production'");
		expect(header).toContain("environment: production");
		const record = job.indexOf("record-production-rollback-point.mjs");
		const migrate = job.indexOf("wrangler d1 migrations apply");
		expect(record).toBeGreaterThan(-1);
		expect(record).toBeLessThan(migrate);
		expect(workflow.indexOf("record-production-rollback-point.mjs")).toBe(
			jobStart + record,
		);
	});
});
