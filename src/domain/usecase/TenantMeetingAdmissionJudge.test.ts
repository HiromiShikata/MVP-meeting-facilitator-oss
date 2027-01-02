import { describe, expect, it } from "vitest";
import type { Plan } from "../entity/Plan";
import type {
	TenantContract,
	TenantContractStatus,
} from "../entity/TenantContract";
import type { TenantUsage } from "../entity/TenantUsage";
import { TenantMeetingAdmissionJudge } from "./TenantMeetingAdmissionJudge";

const nowIso = "2026-01-20T00:00:00.000Z";
const periodStartIso = "2026-01-01T00:00:00.000Z";

const plan: Plan = {
	id: "small",
	monthlyAmountExcludingTaxYen: 10000,
	monthlyAmountIncludingTaxYen: 11000,
	includedMeetingMinutes: 600,
	billingPeriod: "monthly",
	stripePriceId: "price_small",
};

const contractOf = (status: TenantContractStatus): TenantContract => ({
	tenantId: "tenant-a",
	planId: "small",
	status,
	currentPeriodStartIso: periodStartIso,
	currentPeriodEndIso: "2026-02-01T00:00:00.000Z",
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	stripeCustomerId: "cus_a",
	stripeSubscriptionId: "sub_a",
	lastStripeEventAtIso: null,
});

const usageOf = (
	usedMinutes: number,
	periodStart = periodStartIso,
): TenantUsage => ({
	tenantId: "tenant-a",
	periodStartIso: periodStart,
	meetingId: `meeting-${usedMinutes}-${periodStart}`,
	usedMinutes,
});

describe("TenantMeetingAdmissionJudge", () => {
	it.each([
		["no contract is admitted", null, null, [], true, "noContract"],
		[
			"an active contract with no usage is admitted",
			contractOf("active"),
			plan,
			[],
			true,
			"admitted",
		],
		[
			"a cancelScheduled contract is admitted until the period ends",
			contractOf("cancelScheduled"),
			plan,
			[usageOf(100)],
			true,
			"admitted",
		],
		[
			"an awaitingPayment contract is not admitted",
			contractOf("awaitingPayment"),
			plan,
			[],
			false,
			"accessStopped",
		],
		[
			"a paymentFailed contract is not admitted",
			contractOf("paymentFailed"),
			plan,
			[],
			false,
			"accessStopped",
		],
		[
			"one minute under the limit is admitted",
			contractOf("active"),
			plan,
			[usageOf(599)],
			true,
			"admitted",
		],
		[
			"usage at the limit is not admitted",
			contractOf("active"),
			plan,
			[usageOf(600)],
			false,
			"includedMeetingMinutesReached",
		],
		[
			"usage in an earlier period is not counted",
			contractOf("active"),
			plan,
			[usageOf(600, "2025-12-01T00:00:00.000Z")],
			true,
			"admitted",
		],
	] as const)(
		"%s",
		(_label, contract, currentPlan, usages, admitted, reason) => {
			expect(
				TenantMeetingAdmissionJudge({
					contract,
					plan: currentPlan,
					usages: [...usages],
					nowIso,
				}),
			).toEqual({ admitted, reason });
		},
	);

	it("throws when a contract has no plan to read the included minutes from", () => {
		expect(() =>
			TenantMeetingAdmissionJudge({
				contract: contractOf("active"),
				plan: null,
				usages: [],
				nowIso,
			}),
		).toThrow("tenantContractPlanMissing");
	});
});
