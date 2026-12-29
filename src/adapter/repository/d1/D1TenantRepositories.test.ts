import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { TenantAuditLog } from "../../../domain/entity/TenantAuditLog";
import type { TenantDataExport } from "../../../domain/entity/TenantDataExport";
import { D1TenantAuditLogRepository } from "./D1TenantAuditLogRepository";
import { D1TenantDataExportRepository } from "./D1TenantDataExportRepository";
import {
	NON_TENANT_TABLES,
	TENANT_LINKED_TABLES,
	TENANT_OWNED_TABLES,
} from "../../../domain/entity/TenantDataTable";
import { D1TenantDataRepository } from "./D1TenantDataRepository";
import type {
	D1RepositoryDatabase,
	D1RepositoryStatement,
} from "./D1RepositoryDatabase";

class SqliteD1Database implements D1RepositoryDatabase {
	constructor(private readonly database: DatabaseSync) {}
	prepare(query: string): D1RepositoryStatement {
		const statement = this.database.prepare(query);
		let values: unknown[] = [];
		const bound: D1RepositoryStatement = {
			bind: (...args: unknown[]) => {
				values = args;
				return bound;
			},
			all: async <T = Record<string, unknown>>() => ({
				results: statement.all(...values) as T[],
			}),
			first: async <T = Record<string, unknown>>() =>
				(statement.get(...values) as T | undefined) ?? null,
			run: async () => statement.run(...values),
		};
		return bound;
	}
}

const createDatabase = () => {
	const database = new DatabaseSync(":memory:");
	for (const file of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((name) => name.endsWith(".sql"))
		.sort())
		database.exec(
			readFileSync(resolve(process.cwd(), "migrations", file), "utf8"),
		);
	return { database, db: new SqliteD1Database(database) };
};

const audit = (
	id: string,
	tenantId: string,
	occurredAtIso: string,
	userId = "u-1",
): TenantAuditLog => ({
	id,
	tenantId,
	userId,
	action: "roleUpdate",
	targetType: "role",
	targetId: "role-1",
	occurredAtIso,
	clientIp: "203.0.113.7",
});

describe("D1TenantAuditLogRepository", () => {
	it("appends, lists newest first with cursor, filters, and isolates tenants", async () => {
		const { database, db } = createDatabase();
		try {
			const repository = new D1TenantAuditLogRepository(db);
			await repository.append(
				audit("l-1", "tenant-a", "2026-12-01T00:00:00.000Z"),
			);
			await repository.append(
				audit("l-2", "tenant-a", "2026-12-02T00:00:00.000Z", "u-2"),
			);
			await repository.append(
				audit("l-3", "tenant-a", "2026-12-02T00:00:00.000Z"),
			);
			await repository.append(
				audit("l-x", "tenant-b", "2026-12-03T00:00:00.000Z"),
			);

			const base = {
				tenantId: "tenant-a",
				fromIso: null,
				toIso: null,
				userId: null,
				afterId: null,
				limit: 10,
			};
			expect((await repository.list(base)).map((row) => row.id)).toEqual([
				"l-3",
				"l-2",
				"l-1",
			]);
			expect(
				(await repository.list({ ...base, limit: 2 })).map((row) => row.id),
			).toEqual(["l-3", "l-2"]);
			expect(
				(await repository.list({ ...base, afterId: "l-3", limit: 1 })).map(
					(row) => row.id,
				),
			).toEqual(["l-2"]);
			expect(
				(await repository.list({ ...base, userId: "u-2" })).map(
					(row) => row.id,
				),
			).toEqual(["l-2"]);
			expect(
				(
					await repository.list({
						...base,
						fromIso: "2026-12-02T00:00:00.000Z",
					})
				).map((row) => row.id),
			).toEqual(["l-3", "l-2"]);
			expect(await repository.list({ ...base, afterId: "missing" })).toEqual(
				[],
			);
			expect(
				(await repository.list({ ...base, afterId: "l-2", limit: 10 })).map(
					(row) => row.id,
				),
			).toEqual(["l-1"]);
			expect(
				Object.keys((await repository.list(base))[0] ?? {}).sort(),
			).toEqual([
				"action",
				"clientIp",
				"id",
				"occurredAtIso",
				"targetId",
				"targetType",
				"tenantId",
				"userId",
			]);
		} finally {
			database.close();
		}
	});
});

describe("D1TenantDataExportRepository", () => {
	it("saves, finds and lists exports of one tenant", async () => {
		const { database, db } = createDatabase();
		try {
			const repository = new D1TenantDataExportRepository(db);
			const ready: TenantDataExport = {
				id: "e-1",
				tenantId: "tenant-a",
				requestedByUserId: "u-1",
				status: "ready",
				objectKey: "tenant-exports/tenant-a/e-1.json",
				requestedAtIso: "2026-12-28T00:00:00.000Z",
				expiresAtIso: "2027-01-04T00:00:00.000Z",
			};
			await repository.save(ready);
			await repository.save({
				...ready,
				id: "e-failed",
				status: "failed",
				objectKey: null,
				expiresAtIso: null,
			});
			await repository.save({ ...ready, id: "e-b", tenantId: "tenant-b" });
			expect(await repository.findById("tenant-a", "e-1")).toEqual(ready);
			expect(await repository.findById("tenant-b", "e-1")).toBeNull();
			expect(
				(await repository.listByTenant("tenant-a")).map((row) => row.id).sort(),
			).toEqual(["e-1", "e-failed"]);
			await repository.save({
				...ready,
				status: "failed",
				objectKey: null,
				expiresAtIso: null,
			});
			expect((await repository.findById("tenant-a", "e-1"))?.status).toBe(
				"failed",
			);
		} finally {
			database.close();
		}
	});
});

describe("D1TenantDataRepository", () => {
	it("lists one tenant's rows through links, collects stored keys, and deletes only that tenant", async () => {
		const { database, db } = createDatabase();
		try {
			database.exec(`
				INSERT INTO tenants (id, company_name, slug, status, created_at) VALUES ('tenant-a','A','a','active','2026-01-01T00:00:00.000Z'), ('tenant-b','B','b','active','2026-01-01T00:00:00.000Z');
				INSERT INTO users (id, tenant_id, name, email, password_hash, status, created_at) VALUES ('u-a','tenant-a','A','a@example.com','PH-A','active','2026-01-01T00:00:00.000Z'), ('u-b','tenant-b','B','b@example.com','PH-B','active','2026-01-01T00:00:00.000Z');
				INSERT INTO meetings (id, tenant_id, organization_id, calendar_event_id, title, starts_at, ends_at, meet_url, status) VALUES ('m-a','tenant-a','o','c','t','2026-01-01T00:00:00.000Z','2026-01-01T01:00:00.000Z','u','done'), ('m-b','tenant-b','o','c','t','2026-01-01T00:00:00.000Z','2026-01-01T01:00:00.000Z','u','done');
				INSERT INTO meeting_consent_requests (id, meeting_id, target, text, asked_at) VALUES ('q-a','m-a','t','x','2026-01-01T00:00:00.000Z'), ('q-b','m-b','t','x','2026-01-01T00:00:00.000Z');
				INSERT INTO meeting_consent_answers (id, request_id, text, judgement, answered_at) VALUES ('an-a','q-a','y','yes','2026-01-01T00:00:00.000Z'), ('an-b','q-b','y','yes','2026-01-01T00:00:00.000Z');
				INSERT INTO meeting_recordings (meeting_id, object_key, thumbnail_key, size_bytes) VALUES ('m-a','recordings/a.mp4','recordings/a.jpg',1), ('m-b','recordings/b.mp4',NULL,1);
				INSERT INTO tenant_data_exports (id, tenant_id, requested_by_user_id, status, object_key, requested_at_iso, expires_at_iso) VALUES ('e-a','tenant-a','u-a','ready','tenant-exports/tenant-a/e-a.json','2026-01-01T00:00:00.000Z','2026-01-08T00:00:00.000Z');
			`);
			const repository = new D1TenantDataRepository(db);

			expect(
				(await repository.listRows("tenant-a", "meeting_consent_answers")).map(
					(row) => row.id,
				),
			).toEqual(["an-a"]);
			expect(
				(await repository.listRows("tenant-a", "tenants")).map((row) => row.id),
			).toEqual(["tenant-a"]);
			expect(
				await repository.listRows("tenant-a", "meeting_participants"),
			).toEqual([]);
			expect((await repository.listObjectKeys("tenant-a")).sort()).toEqual([
				"recordings/a.jpg",
				"recordings/a.mp4",
				"tenant-exports/tenant-a/e-a.json",
			]);

			await repository.deleteAllRows("tenant-a");
			await repository.deleteAllRows("tenant-a");
			const count = (table: string) =>
				(
					database.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as {
						n: number;
					}
				).n;
			expect(count("tenants")).toBe(1);
			expect(count("users")).toBe(1);
			expect(count("meetings")).toBe(1);
			expect(count("meeting_consent_answers")).toBe(1);
			expect(count("meeting_recordings")).toBe(1);
			expect(count("tenant_data_exports")).toBe(0);
			expect(
				(
					database.prepare("SELECT id FROM tenants").all() as Array<{
						id: string;
					}>
				)[0]?.id,
			).toBe("tenant-b");
		} finally {
			database.close();
		}
	});
});

describe("tenant table classification", () => {
	it("classifies every table created by the migrations exactly once", () => {
		const { database } = createDatabase();
		try {
			const migrationTables = (
				database
					.prepare(
						"SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
					)
					.all() as { name: string }[]
			).map((row) => row.name);
			const classified = [
				...TENANT_OWNED_TABLES.map((entry) => entry.table),
				...TENANT_LINKED_TABLES.map((entry) => entry.table),
				...NON_TENANT_TABLES.map((entry) => entry.table),
			];
			expect(new Set(classified).size).toBe(classified.length);
			expect([...new Set(classified)].sort()).toEqual(migrationTables);
		} finally {
			database.close();
		}
	});
});
