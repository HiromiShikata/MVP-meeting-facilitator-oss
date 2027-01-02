import { describe, expect, it } from "vitest";
import type { BillingContract } from "../../settings-billing/domain/BillingView";
import { tenantAccessStopKindOf } from "./TenantAccessStop";

const withStatus = (status: BillingContract["status"]): BillingContract => ({
	status,
	planId: "plan-standard",
	currentPeriodStartIso: null,
	currentPeriodEndIso: null,
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	includedMeetingMinutes: 1800,
	monthlyAmountIncludingTaxYen: 1100,
	monthlyAmountExcludingTaxYen: 1000,
	usedMeetingMinutes: 0,
	remainingMeetingMinutes: 1800,
});

describe("tenantAccessStopKindOf", () => {
	it.each([
		{ contract: null, expected: null },
		{ contract: withStatus("active"), expected: null },
		{ contract: withStatus("cancelScheduled"), expected: null },
		{ contract: withStatus("paymentFailed"), expected: "paymentFailed" },
		{ contract: withStatus("awaitingPayment"), expected: "paymentFailed" },
		{ contract: withStatus("ended"), expected: "ended" },
	])("contract $contract.status gives $expected", ({ contract, expected }) => {
		expect(tenantAccessStopKindOf(contract)).toBe(expected);
	});
});
