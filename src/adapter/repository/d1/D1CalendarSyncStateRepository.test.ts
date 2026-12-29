import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { D1CalendarSyncStateRepository } from "./D1CalendarSyncStateRepository";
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
			bind: (...parameters: unknown[]) => {
				values = parameters;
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
	for (const migration of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((file) => file.endsWith(".sql"))
		.sort())
		database.exec(
			readFileSync(resolve(process.cwd(), "migrations", migration), "utf8"),
		);
	return { database, repositoryDatabase: new SqliteD1Database(database) };
};

describe("D1CalendarSyncStateRepository", () => {
	it("persists, replaces, reads, and deletes sync tokens in the migrated table", async () => {
		const { database, repositoryDatabase } = createDatabase();
		try {
			const repository = new D1CalendarSyncStateRepository(repositoryDatabase, {
				nowIso: () => "2026-12-28T12:00:00.000Z",
			});
			expect(
				await repository.findSyncToken("meeting@kakuu.example"),
			).toBeNull();
			await repository.saveSyncToken("meeting@kakuu.example", "token-a");
			expect(await repository.findSyncToken("meeting@kakuu.example")).toBe(
				"token-a",
			);
			await repository.saveSyncToken("meeting@kakuu.example", "token-b");
			expect(await repository.findSyncToken("meeting@kakuu.example")).toBe(
				"token-b",
			);
			const row = database
				.prepare(
					"SELECT calendar_id, sync_token, updated_at FROM calendar_sync_state",
				)
				.get();
			expect(row).toEqual({
				calendar_id: "meeting@kakuu.example",
				sync_token: "token-b",
				updated_at: "2026-12-28T12:00:00.000Z",
			});
			await repository.deleteSyncToken("meeting@kakuu.example");
			expect(
				await repository.findSyncToken("meeting@kakuu.example"),
			).toBeNull();
		} finally {
			database.close();
		}
	});
});
