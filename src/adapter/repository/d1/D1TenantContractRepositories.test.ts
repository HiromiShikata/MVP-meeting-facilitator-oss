import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { TenantContract } from "../../../domain/entity/TenantContract";
import { D1TenantContractRepository } from "./D1TenantContractRepository";
import { D1TenantPaymentRepository } from "./D1TenantPaymentRepository";
import { D1TenantStripeEventRepository } from "./D1TenantStripeEventRepository";
import { D1TenantUsageRepository } from "./D1TenantUsageRepository";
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
	return new SqliteD1Database(database);
};

const contractOf = (
	tenantId: string,
	overrides: Partial<TenantContract> = {},
): TenantContract => ({
	tenantId,
	planId: "standard",
	status: "awaitingPayment",
	currentPeriodStartIso: null,
	currentPeriodEndIso: null,
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	stripeCustomerId: null,
	stripeSubscriptionId: null,
	lastStripeEventAtIso: null,
	...overrides,
});

describe("D1TenantContractRepository", () => {
	it("saves and reads a contract, replacing the saved row on the next save", async () => {
		const repository = new D1TenantContractRepository(createDatabase());
		const first = contractOf("tenant-a");
		await repository.save(first);
		expect(await repository.findByTenantId("tenant-a")).toEqual(first);
		const active = contractOf("tenant-a", {
			status: "active",
			currentPeriodStartIso: "2026-02-01T00:00:00.000Z",
			currentPeriodEndIso: "2026-03-01T00:00:00.000Z",
			stripeCustomerId: "cus_a",
			stripeSubscriptionId: "sub_a",
			lastStripeEventAtIso: "2026-02-01T00:00:01.000Z",
		});
		await repository.save(active);
		expect(await repository.findByTenantId("tenant-a")).toEqual({
			...active,
			revision: 1,
		});
	});

	it("does not let a second save made from the same read overwrite the first", async () => {
		const repository = new D1TenantContractRepository(createDatabase());
		await repository.save(
			contractOf("tenant-a", {
				lastStripeEventAtIso: "2026-01-05T00:00:00.000Z",
			}),
		);
		const read = await repository.findByTenantId("tenant-a");
		if (read === null) throw new Error("contract missing");
		expect(
			await repository.saveIfLastStripeEventIs(
				{ ...read, status: "paymentFailed" },
				read.lastStripeEventAtIso,
			),
		).toBe(true);
		expect(
			await repository.saveIfLastStripeEventIs(
				{ ...read, cancelRequestedAtIso: "2026-01-06T00:00:00.000Z" },
				read.lastStripeEventAtIso,
			),
		).toBe(false);
		expect((await repository.findByTenantId("tenant-a"))?.status).toBe(
			"paymentFailed",
		);
	});

	it("never returns another tenant's contract, and replaces a contract only while its last Stripe event time is the expected one", async () => {
		const repository = new D1TenantContractRepository(createDatabase());
		await repository.save(
			contractOf("tenant-a", {
				lastStripeEventAtIso: "2026-01-01T00:00:00.000Z",
			}),
		);
		await repository.save(contractOf("tenant-b"));
		expect(await repository.findByTenantId("tenant-missing")).toBeNull();
		expect(
			await repository.saveIfLastStripeEventIs(
				contractOf("tenant-a", {
					status: "active",
					lastStripeEventAtIso: "2026-01-02T00:00:00.000Z",
				}),
				"2025-12-31T00:00:00.000Z",
			),
		).toBe(false);
		expect((await repository.findByTenantId("tenant-a"))?.status).toBe(
			"awaitingPayment",
		);
		expect(
			await repository.saveIfLastStripeEventIs(
				contractOf("tenant-a", {
					status: "active",
					lastStripeEventAtIso: "2026-01-02T00:00:00.000Z",
				}),
				"2026-01-01T00:00:00.000Z",
			),
		).toBe(true);
		expect(await repository.findByTenantId("tenant-a")).toMatchObject({
			status: "active",
			lastStripeEventAtIso: "2026-01-02T00:00:00.000Z",
		});
		expect((await repository.findByTenantId("tenant-b"))?.status).toBe(
			"awaitingPayment",
		);
	});

	it("inserts a contract only when no row exists and keeps the stored row otherwise", async () => {
		const repository = new D1TenantContractRepository(createDatabase());
		const stored = contractOf("tenant-a", { planId: "standard" });
		expect(await repository.insertIfAbsent(stored)).toBe(true);
		expect(
			await repository.insertIfAbsent(contractOf("tenant-a", { planId: "" })),
		).toBe(false);
		expect(await repository.findByTenantId("tenant-a")).toEqual(stored);
	});

	it("lists only ended contracts whose deletion day has come", async () => {
		const repository = new D1TenantContractRepository(createDatabase());
		await repository.save(
			contractOf("tenant-due", {
				status: "ended",
				deletionScheduledAtIso: "2026-03-01T00:00:00.000Z",
			}),
		);
		await repository.save(
			contractOf("tenant-later", {
				status: "ended",
				deletionScheduledAtIso: "2026-06-01T00:00:00.000Z",
			}),
		);
		await repository.save(
			contractOf("tenant-active", {
				status: "active",
				deletionScheduledAtIso: "2026-01-01T00:00:00.000Z",
			}),
		);
		await repository.save(
			contractOf("tenant-without-date", {
				status: "ended",
				deletionScheduledAtIso: null,
			}),
		);
		expect(
			await repository.listTenantIdsDueForDeletion("2026-03-01T00:00:00.000Z"),
		).toEqual(["tenant-due"]);
	});
});

describe("D1TenantPaymentRepository", () => {
	it("keeps one row per invoice and result, and lists a tenant's payments only", async () => {
		const repository = new D1TenantPaymentRepository(createDatabase());
		const failed = {
			stripeInvoiceId: "in_1",
			tenantId: "tenant-a",
			stripeSubscriptionId: "sub_a",
			result: "failed" as const,
			amountIncludingTaxYen: 1100,
			occurredAtIso: "2026-01-02T00:00:00.000Z",
		};
		const succeeded = {
			...failed,
			result: "succeeded" as const,
			occurredAtIso: "2026-01-03T00:00:00.000Z",
		};
		await repository.save(failed);
		await repository.save(failed);
		await repository.save(succeeded);
		await repository.save({
			...failed,
			stripeInvoiceId: "in_2",
			tenantId: "tenant-b",
			stripeSubscriptionId: "sub_b",
		});
		expect(await repository.listByTenant("tenant-a")).toEqual([
			succeeded,
			failed,
		]);
	});
});

describe("D1TenantUsageRepository", () => {
	it("counts a meeting once per period and lists only that period and tenant", async () => {
		const repository = new D1TenantUsageRepository(createDatabase());
		const usage = {
			tenantId: "tenant-a",
			periodStartIso: "2026-01-01T00:00:00.000Z",
			meetingId: "m1",
			usedMinutes: 3,
		};
		expect(await repository.add(usage)).toBe(true);
		expect(await repository.add(usage)).toBe(false);
		expect(
			await repository.add({
				...usage,
				periodStartIso: "2026-02-01T00:00:00.000Z",
			}),
		).toBe(true);
		expect(await repository.add({ ...usage, tenantId: "tenant-b" })).toBe(true);
		expect(
			await repository.listByPeriod("tenant-a", "2026-01-01T00:00:00.000Z"),
		).toEqual([usage]);
	});
});

describe("D1TenantStripeEventRepository", () => {
	it("reports an event as processed only after it is marked", async () => {
		const repository = new D1TenantStripeEventRepository(createDatabase());
		expect(await repository.hasProcessed("evt_1")).toBe(false);
		expect(
			await repository.markProcessed({
				eventId: "evt_1",
				tenantId: null,
				processedAtIso: "2026-01-02T00:00:00.000Z",
			}),
		).toBe(true);
		expect(
			await repository.markProcessed({
				eventId: "evt_1",
				tenantId: null,
				processedAtIso: "2026-01-02T00:00:00.000Z",
			}),
		).toBe(false);
		expect(await repository.hasProcessed("evt_1")).toBe(true);
		expect(await repository.hasProcessed("evt_2")).toBe(false);
	});
});
