import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describeTenantMeetingMinuteReservationRepositoryContract } from "../../../domain/usecase/testing/tenantMeetingMinuteReservationRepositoryContract";
import { D1TenantMeetingMinuteReservationRepository } from "./D1TenantMeetingMinuteReservationRepository";
import { D1TenantUsageRepository } from "./D1TenantUsageRepository";
import type {
	D1RepositoryDatabase,
	D1RepositoryStatement,
} from "./D1RepositoryDatabase";
import { createNodeSqliteDatabase } from "./nodeSqliteDatabase";

const d1Compatible = (database: DatabaseSync): D1RepositoryDatabase => {
	const inner = createNodeSqliteDatabase(database);
	const wrap = (current: D1RepositoryStatement): D1RepositoryStatement => ({
		bind: (...values) => wrap(current.bind(...values)),
		all: <T = Record<string, unknown>>() => current.all<T>(),
		first: <T = Record<string, unknown>>() => current.first<T>(),
		run: async () => {
			const result = (await current.run()) as { changes: number | bigint };
			return { success: true, meta: { changes: Number(result.changes) } };
		},
	});
	return { prepare: (query) => wrap(inner.prepare(query)) };
};

const createDatabase = () => {
	const database = new DatabaseSync(":memory:");
	for (const migration of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((file) => file.endsWith(".sql"))
		.sort())
		database.exec(
			readFileSync(resolve(process.cwd(), "migrations", migration), "utf8"),
		);
	return d1Compatible(database);
};

describeTenantMeetingMinuteReservationRepositoryContract("D1", () => {
	const db = createDatabase();
	return {
		reservations: new D1TenantMeetingMinuteReservationRepository(db),
		usages: new D1TenantUsageRepository(db),
	};
});
