import { describe, expect, it } from "vitest";
import type { TenantContract } from "../entity/TenantContract";
import { InMemoryTenantUsageRepository } from "./testing/tenantContractInMemoryRepositories";
import { TenantUsageAdd } from "./TenantUsageAdd";

const periodStartIso = "2026-01-01T00:00:00.000Z";

const contract: TenantContract = {
	tenantId: "tenant-a",
	planId: "standard",
	status: "active",
	currentPeriodStartIso: periodStartIso,
	currentPeriodEndIso: "2026-02-01T00:00:00.000Z",
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	stripeCustomerId: "cus_a",
	stripeSubscriptionId: "sub_a",
	lastStripeEventAtIso: null,
};

describe("TenantUsageAdd", () => {
	it("counts nothing for a tenant without a contract", async () => {
		const usages = new InMemoryTenantUsageRepository();
		expect(
			await TenantUsageAdd(
				{ usages },
				{ contract: null, meetingId: "m1", botSessionSeconds: [600] },
			),
		).toEqual({ counted: false, reason: "noContract" });
		expect(usages.rows).toEqual([]);
	});

	it.each([
		[[1], 1],
		[[60], 1],
		[[61], 2],
		[[1, 60, 61], 4],
		[[0], 0],
		[[], 0],
	])(
		"rounds each bot session %j up to whole minutes to %i",
		async (botSessionSeconds, expected) => {
			const usages = new InMemoryTenantUsageRepository();
			expect(
				await TenantUsageAdd(
					{ usages },
					{ contract, meetingId: "m1", botSessionSeconds },
				),
			).toEqual({ counted: true, usedMinutes: expected });
			expect(usages.rows).toEqual([
				{
					tenantId: "tenant-a",
					periodStartIso,
					meetingId: "m1",
					usedMinutes: expected,
				},
			]);
		},
	);

	it("throws when the contract has no period to count the usage in", async () => {
		const usages = new InMemoryTenantUsageRepository();
		await expect(
			TenantUsageAdd(
				{ usages },
				{
					contract: { ...contract, currentPeriodStartIso: null },
					meetingId: "m1",
					botSessionSeconds: [60],
				},
			),
		).rejects.toThrow("tenantContractPeriodStartMissing");
		expect(usages.rows).toEqual([]);
	});

	it("counts the same meeting result only once when it arrives twice", async () => {
		const usages = new InMemoryTenantUsageRepository();
		await TenantUsageAdd(
			{ usages },
			{ contract, meetingId: "m1", botSessionSeconds: [120] },
		);
		expect(
			await TenantUsageAdd(
				{ usages },
				{ contract, meetingId: "m1", botSessionSeconds: [120] },
			),
		).toEqual({ counted: false, reason: "alreadyCounted" });
		expect(usages.rows.length).toBe(1);
	});

	it("adds concurrent meetings separately", async () => {
		const usages = new InMemoryTenantUsageRepository();
		await TenantUsageAdd(
			{ usages },
			{ contract, meetingId: "m1", botSessionSeconds: [120] },
		);
		await TenantUsageAdd(
			{ usages },
			{ contract, meetingId: "m2", botSessionSeconds: [30] },
		);
		expect(usages.rows.map((row) => row.usedMinutes)).toEqual([2, 1]);
	});
});
