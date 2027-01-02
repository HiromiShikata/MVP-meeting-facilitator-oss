import { describe, expect, it } from "vitest";
import type {
	TenantContract,
	TenantContractStatus,
} from "../entity/TenantContract";
import { TenantAccessResolve } from "./TenantAccessResolve";

const nowIso = "2026-03-01T00:00:00.000Z";

const contractOf = (
	status: TenantContractStatus,
	deletionScheduledAtIso: string | null = null,
): TenantContract => ({
	tenantId: "tenant-a",
	planId: "standard",
	status,
	currentPeriodStartIso: "2026-01-01T00:00:00.000Z",
	currentPeriodEndIso: "2026-02-01T00:00:00.000Z",
	cancelRequestedAtIso: null,
	deletionScheduledAtIso,
	stripeCustomerId: "cus_a",
	stripeSubscriptionId: "sub_a",
	lastStripeEventAtIso: null,
});

describe("TenantAccessResolve", () => {
	it.each([
		[
			"no contract (self-use tenant)",
			null,
			{ meetingsAndBots: true, billingAndExport: true },
		],
		[
			"active",
			contractOf("active"),
			{ meetingsAndBots: true, billingAndExport: true },
		],
		[
			"cancelScheduled",
			contractOf("cancelScheduled"),
			{ meetingsAndBots: true, billingAndExport: true },
		],
		[
			"awaitingPayment",
			contractOf("awaitingPayment"),
			{ meetingsAndBots: false, billingAndExport: true },
		],
		[
			"paymentFailed",
			contractOf("paymentFailed"),
			{ meetingsAndBots: false, billingAndExport: true },
		],
		[
			"ended inside the 90 days",
			contractOf("ended", "2026-05-02T00:00:00.000Z"),
			{ meetingsAndBots: false, billingAndExport: true },
		],
		[
			"ended after the deletion date",
			contractOf("ended", "2026-02-15T00:00:00.000Z"),
			{ meetingsAndBots: false, billingAndExport: false },
		],
	])("%s", (_label, contract, expected) => {
		expect(TenantAccessResolve({ contract, nowIso })).toEqual(expected);
	});
});
