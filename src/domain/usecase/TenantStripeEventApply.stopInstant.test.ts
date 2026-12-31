import { describe, expect, it } from "vitest";
import type {
	TenantContract,
	TenantContractStatus,
} from "../entity/TenantContract";
import {
	STRIPE_PRODUCT_KEY,
	type TenantStripeEvent,
} from "../entity/TenantStripeEvent";
import { TenantStripeEventApply } from "./TenantStripeEventApply";
import {
	InMemoryTenantCheckoutSessionRepository,
	InMemoryTenantContractRepository,
	InMemoryTenantPaymentRepository,
	InMemoryTenantStripeEventRepository,
} from "./testing/tenantContractInMemoryRepositories";

const earlierStopIso = "2026-01-10T00:00:00.000Z";
const eventIso = "2026-01-20T00:00:00.000Z";

const base = {
	id: "evt",
	createdAtIso: eventIso,
	productKey: STRIPE_PRODUCT_KEY,
	tenantId: "tenant-a",
	subscriptionId: "sub_a",
};
const paymentFailed: TenantStripeEvent = {
	...base,
	type: "invoice.payment_failed",
	invoiceId: "in_a",
	amountDueYen: 1100,
};
const deleted: TenantStripeEvent = {
	...base,
	type: "customer.subscription.deleted",
	currentPeriodEndIso: null,
};

const contractOf = (
	status: TenantContractStatus,
	stoppedAtIso: string | null,
): TenantContract & { stoppedAtIso: string | null } => ({
	tenantId: "tenant-a",
	planId: "standard",
	status,
	currentPeriodStartIso: "2026-01-01T00:00:00.000Z",
	currentPeriodEndIso: "2026-02-01T00:00:00.000Z",
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	stripeCustomerId: "cus_a",
	stripeSubscriptionId: "sub_a",
	lastStripeEventAtIso: null,
	stoppedAtIso,
});

describe("TenantStripeEventApply stop instant", () => {
	it.each([
		{
			label: "active to paymentFailed takes the event time",
			contract: contractOf("active", null),
			event: paymentFailed,
			expected: eventIso,
		},
		{
			label: "active to ended takes the event time",
			contract: contractOf("active", null),
			event: deleted,
			expected: eventIso,
		},
		{
			label: "a second failure moves the stop to the latest failure",
			contract: contractOf("paymentFailed", earlierStopIso),
			event: paymentFailed,
			expected: eventIso,
		},
		{
			label: "paymentFailed to ended keeps the first stop",
			contract: contractOf("paymentFailed", earlierStopIso),
			event: deleted,
			expected: earlierStopIso,
		},
		{
			label: "a new failure after a recovery takes the new event time",
			contract: contractOf("active", earlierStopIso),
			event: paymentFailed,
			expected: eventIso,
		},
	])("$label", async ({ contract, event, expected }) => {
		const contracts = new InMemoryTenantContractRepository([contract]);
		await TenantStripeEventApply(
			{
				contracts,
				checkouts: new InMemoryTenantCheckoutSessionRepository(),
				payments: new InMemoryTenantPaymentRepository(),
				stripeEvents: new InMemoryTenantStripeEventRepository(),
				clock: { nowIso: () => "2026-01-25T00:00:00.000Z" },
			},
			event,
		);
		expect(await contracts.findByTenantId("tenant-a")).toMatchObject({
			stoppedAtIso: expected,
		});
	});
});
