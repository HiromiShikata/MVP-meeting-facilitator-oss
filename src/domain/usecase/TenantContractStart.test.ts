import { describe, expect, it } from "vitest";
import type { TenantContract } from "../entity/TenantContract";
import { InMemoryTenantContractRepository } from "./testing/tenantContractInMemoryRepositories";
import { TenantContractStart } from "./TenantContractStart";

describe("TenantContractStart", () => {
	it("keeps a contract that is stored after the existence check", async () => {
		const repository = new InMemoryTenantContractRepository();
		const readContract = repository.findByTenantId.bind(repository);
		const stored: TenantContract = {
			tenantId: "tenant-a",
			planId: "standard",
			status: "awaitingPayment",
			currentPeriodStartIso: null,
			currentPeriodEndIso: null,
			cancelRequestedAtIso: null,
			deletionScheduledAtIso: null,
			stripeCustomerId: null,
			stripeSubscriptionId: null,
			lastStripeEventAtIso: null,
		};
		let reads = 0;
		repository.findByTenantId = async (tenantId: string) => {
			reads += 1;
			if (reads !== 1) return readContract(tenantId);
			repository.rows.set(tenantId, stored);
			return null;
		};
		await TenantContractStart({ contracts: repository }, "tenant-a");
		expect(await readContract("tenant-a")).toEqual(stored);
	});
});
