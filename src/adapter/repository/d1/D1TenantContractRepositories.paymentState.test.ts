import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { TenantAccessResolve } from "../../../domain/usecase/TenantAccessResolve";
import { D1TenantContractRepository } from "./D1TenantContractRepository";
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
	for (const migration of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((file) => file.endsWith(".sql"))
		.sort())
		database.exec(
			readFileSync(resolve(process.cwd(), "migrations", migration), "utf8"),
		);
	return { database, repositoryDatabase: new SqliteD1Database(database) };
};

describe("D1TenantContractRepository payment-state migration", () => {
	it("keeps a legacy active row usable after the migrated row is read", async () => {
		const { database, repositoryDatabase } = createDatabase();
		try {
			database
				.prepare(
					`INSERT INTO tenant_contracts
					 (tenant_id, plan_id, status, current_period_start_iso,
					  current_period_end_iso, cancel_requested_at_iso,
					  deletion_scheduled_at_iso, stripe_customer_id,
					  stripe_subscription_id, last_stripe_event_at_iso)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				)
				.run(
					"tenant-before-payment-state",
					"standard",
					"active",
					"2026-01-01T00:00:00.000Z",
					"2026-02-01T00:00:00.000Z",
					null,
					null,
					"cus_before",
					"sub_before",
					null,
				);

			const contract = await new D1TenantContractRepository(
				repositoryDatabase,
			).findByTenantId("tenant-before-payment-state");

			expect(contract).toEqual({
				tenantId: "tenant-before-payment-state",
				planId: "standard",
				status: "active",
				currentPeriodStartIso: "2026-01-01T00:00:00.000Z",
				currentPeriodEndIso: "2026-02-01T00:00:00.000Z",
				cancelRequestedAtIso: null,
				deletionScheduledAtIso: null,
				stripeCustomerId: "cus_before",
				stripeSubscriptionId: "sub_before",
				lastStripeEventAtIso: null,
			});
			expect(
				TenantAccessResolve({
					contract,
					nowIso: "2026-01-20T00:00:00.000Z",
				}),
			).toEqual({ meetingsAndBots: true, billingAndExport: true });
		} finally {
			database.close();
		}
	});

	it.each([
		{
			status: "active",
			access: { meetingsAndBots: true, billingAndExport: true },
		},
		{
			status: "paymentFailed",
			access: { meetingsAndBots: false, billingAndExport: true },
		},
		{
			status: "cancelScheduled",
			access: { meetingsAndBots: true, billingAndExport: true },
		},
	])(
		"preserves the meaning of a legacy $status row",
		async ({ status, access }) => {
			const { database, repositoryDatabase } = createDatabase();
			try {
				database
					.prepare(
						`INSERT INTO tenant_contracts
					 (tenant_id, plan_id, status, current_period_start_iso,
					  current_period_end_iso, cancel_requested_at_iso,
					  deletion_scheduled_at_iso, stripe_customer_id,
					  stripe_subscription_id, last_stripe_event_at_iso)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
					)
					.run(
						`tenant-before-payment-state-${status}`,
						"standard",
						status,
						"2026-01-01T00:00:00.000Z",
						"2026-02-01T00:00:00.000Z",
						null,
						null,
						`cus_before_${status}`,
						`sub_before_${status}`,
						null,
					);

				const contract = await new D1TenantContractRepository(
					repositoryDatabase,
				).findByTenantId(`tenant-before-payment-state-${status}`);

				expect(
					TenantAccessResolve({
						contract,
						nowIso: "2026-01-20T00:00:00.000Z",
					}),
				).toEqual(access);
			} finally {
				database.close();
			}
		},
	);

	it("stores the two event watermarks through both write paths", async () => {
		const { database, repositoryDatabase } = createDatabase();
		try {
			const repository = new D1TenantContractRepository(repositoryDatabase);
			const contract = {
				tenantId: "tenant-a",
				planId: "standard",
				status: "active" as const,
				currentPeriodStartIso: null,
				currentPeriodEndIso: null,
				cancelRequestedAtIso: null,
				deletionScheduledAtIso: null,
				stripeCustomerId: "cus_a",
				stripeSubscriptionId: "sub_a",
				lastStripeEventAtIso: null,
				lastSubscriptionEventAtIso: "2026-01-10T00:00:00.000Z",
				lastPeriodEventAtIso: "2026-01-11T00:00:00.000Z",
			};
			await repository.save(contract);
			expect(await repository.findByTenantId("tenant-a")).toEqual(contract);
			const next = {
				...contract,
				lastSubscriptionEventAtIso: "2026-01-12T00:00:00.000Z",
				lastPeriodEventAtIso: "2026-01-13T00:00:00.000Z",
			};
			expect(await repository.saveIfLastStripeEventIs(next, null)).toBe(true);
			expect(await repository.findByTenantId("tenant-a")).toEqual({
				...next,
				revision: 1,
			});
		} finally {
			database.close();
		}
	});
});
