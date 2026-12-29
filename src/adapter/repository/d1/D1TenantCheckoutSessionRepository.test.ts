import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { D1TenantCheckoutSessionRepository } from "./D1TenantCheckoutSessionRepository";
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

const createRepository = () => {
	const database = new DatabaseSync(":memory:");
	for (const migration of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((file) => file.endsWith(".sql"))
		.sort())
		database.exec(
			readFileSync(resolve(process.cwd(), "migrations", migration), "utf8"),
		);
	return new D1TenantCheckoutSessionRepository(new SqliteD1Database(database));
};

const started = {
	planId: "standard",
	attemptId: "attempt-1",
	startedAtIso: "2026-01-20T00:00:00.000Z",
};

describe("D1TenantCheckoutSessionRepository", () => {
	it("reserves a tenant's checkout once, and only from the state the caller last read", async () => {
		const repository = createRepository();
		expect(
			await repository.reserve({
				tenantId: "tenant-a",
				expected: null,
				next: started,
			}),
		).toBe(true);
		expect(
			await repository.reserve({
				tenantId: "tenant-a",
				expected: null,
				next: { ...started, attemptId: "attempt-2" },
			}),
		).toBe(false);
		expect(
			await repository.reserve({
				tenantId: "tenant-a",
				expected: { attemptId: "attempt-9", stripeSessionId: null },
				next: { ...started, attemptId: "attempt-3" },
			}),
		).toBe(false);
		expect(await repository.findByTenantId("tenant-a")).toEqual({
			tenantId: "tenant-a",
			...started,
			stripeSessionId: null,
		});
	});

	it("attaches the Stripe session only for the attempt that holds the reservation", async () => {
		const repository = createRepository();
		await repository.reserve({
			tenantId: "tenant-a",
			expected: null,
			next: started,
		});
		expect(
			await repository.attachStripeSession({
				tenantId: "tenant-a",
				attemptId: "attempt-9",
				stripeSessionId: "cs_other",
			}),
		).toBe(false);
		expect(
			await repository.attachStripeSession({
				tenantId: "tenant-a",
				attemptId: "attempt-1",
				stripeSessionId: "cs_1",
			}),
		).toBe(true);
		expect((await repository.findByTenantId("tenant-a"))?.stripeSessionId).toBe(
			"cs_1",
		);
	});

	it("takes over an earlier reservation only when it still holds the same attempt and session", async () => {
		const repository = createRepository();
		await repository.reserve({
			tenantId: "tenant-a",
			expected: null,
			next: started,
		});
		await repository.attachStripeSession({
			tenantId: "tenant-a",
			attemptId: "attempt-1",
			stripeSessionId: "cs_1",
		});
		expect(
			await repository.reserve({
				tenantId: "tenant-a",
				expected: { attemptId: "attempt-1", stripeSessionId: null },
				next: { ...started, attemptId: "attempt-2" },
			}),
		).toBe(false);
		expect(
			await repository.reserve({
				tenantId: "tenant-a",
				expected: { attemptId: "attempt-1", stripeSessionId: "cs_1" },
				next: { ...started, attemptId: "attempt-2" },
			}),
		).toBe(true);
		expect(await repository.findByTenantId("tenant-a")).toMatchObject({
			attemptId: "attempt-2",
			stripeSessionId: null,
		});
	});
});
