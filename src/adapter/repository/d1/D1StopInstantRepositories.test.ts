import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { D1TenantContractRepository } from "./D1TenantContractRepository";
import { D1TenantRepository } from "./D1TenantRepository";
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

const stoppedAtIso = "2026-12-20T00:00:00.000Z";

describe("D1 stop instants", () => {
	it("persists the operator stop instant of a tenant", async () => {
		const { database, repositoryDatabase } = createDatabase();
		const tenants = new D1TenantRepository(repositoryDatabase);
		const tenant = {
			id: "tenant-a",
			slug: "a",
			companyName: "A",
			mailDomain: null,
			retentionDays: null,
			status: "stopped" as const,
			stoppedAtIso,
		};
		await tenants.save(tenant);
		expect(await tenants.findById("tenant-a")).toMatchObject({ stoppedAtIso });
		database.close();
	});

	it("persists the contract stop instant through both save paths", async () => {
		const { database, repositoryDatabase } = createDatabase();
		const contracts = new D1TenantContractRepository(repositoryDatabase);
		const contract = {
			tenantId: "tenant-a",
			planId: "standard",
			status: "paymentFailed" as const,
			currentPeriodStartIso: null,
			currentPeriodEndIso: null,
			cancelRequestedAtIso: null,
			deletionScheduledAtIso: null,
			stripeCustomerId: null,
			stripeSubscriptionId: null,
			lastStripeEventAtIso: null,
			stoppedAtIso,
		};
		await contracts.save(contract);
		expect(await contracts.findByTenantId("tenant-a")).toMatchObject({
			stoppedAtIso,
		});
		const laterIso = "2026-12-22T00:00:00.000Z";
		await contracts.saveIfLastStripeEventIs(
			{ ...contract, stoppedAtIso: laterIso },
			null,
		);
		expect(await contracts.findByTenantId("tenant-a")).toMatchObject({
			stoppedAtIso: laterIso,
		});
		database.close();
	});
});
