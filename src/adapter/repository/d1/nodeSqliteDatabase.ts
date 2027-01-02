import type { DatabaseSync, StatementSync } from "node:sqlite";
import type {
	D1RepositoryDatabase,
	D1RepositoryStatement,
} from "./D1RepositoryDatabase";

type SqlValue = string | number | bigint | null | Uint8Array;

const statementOf = (
	prepared: StatementSync,
	values: SqlValue[],
): D1RepositoryStatement => ({
	bind: (...next) => statementOf(prepared, next as SqlValue[]),
	all: async <T = Record<string, unknown>>() => ({
		results: prepared.all(...values) as T[],
	}),
	first: async <T = Record<string, unknown>>() =>
		(prepared.get(...values) as T | undefined) ?? null,
	run: async () => prepared.run(...values),
});

export function createNodeSqliteDatabase(
	database: DatabaseSync,
): D1RepositoryDatabase {
	return {
		prepare: (query) => statementOf(database.prepare(query), []),
	};
}
