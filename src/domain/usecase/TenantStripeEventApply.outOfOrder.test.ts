import { describe, expect, it } from "vitest";
import type { TenantContract } from "../entity/TenantContract";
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

const periodStartIso = "2026-01-01T00:00:00.000Z";
const periodEndIso = "2026-02-01T00:00:00.000Z";
const paymentFailedCreatedAtIso = "2026-01-20T00:00:00.000Z";
const contractChangeCreatedAtIso = "2026-01-21T00:00:00.000Z";

const activeContract = (): TenantContract => ({
	tenantId: "tenant-a",
	planId: "standard",
	status: "active",
	currentPeriodStartIso: periodStartIso,
	currentPeriodEndIso: periodEndIso,
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	stripeCustomerId: "cus_a",
	stripeSubscriptionId: "sub_a",
	lastStripeEventAtIso: null,
});

const paymentFailedEvent = (): TenantStripeEvent => ({
	id: "evt_payment_failed",
	createdAtIso: paymentFailedCreatedAtIso,
	type: "invoice.payment_failed",
	productKey: STRIPE_PRODUCT_KEY,
	tenantId: "tenant-a",
	subscriptionId: "sub_a",
	invoiceId: "in_payment_failed",
	amountDueYen: 1100,
});

const contractChangedEvent = (): TenantStripeEvent => ({
	id: "evt_contract_changed",
	createdAtIso: contractChangeCreatedAtIso,
	type: "customer.subscription.updated",
	productKey: STRIPE_PRODUCT_KEY,
	tenantId: "tenant-a",
	subscriptionId: "sub_a",
	cancelAtPeriodEnd: false,
	currentPeriodEndIso: periodEndIso,
});

const applyEvents = async (events: TenantStripeEvent[]) => {
	const contracts = new InMemoryTenantContractRepository([activeContract()]);
	const payments = new InMemoryTenantPaymentRepository();
	const deps = {
		contracts,
		checkouts: new InMemoryTenantCheckoutSessionRepository(),
		payments,
		stripeEvents: new InMemoryTenantStripeEventRepository(),
		clock: { nowIso: () => contractChangeCreatedAtIso },
	};
	for (const event of events) await TenantStripeEventApply(deps, event);
	return {
		contract: await contracts.findByTenantId("tenant-a"),
		failedPayments: payments.rows.filter((row) => row.result === "failed"),
	};
};

describe("out-of-order Stripe events", () => {
	it("keeps a payment failure that arrives after a later contract change", async () => {
		const outOfOrder = await applyEvents([
			contractChangedEvent(),
			paymentFailedEvent(),
		]);
		const inOrder = await applyEvents([
			paymentFailedEvent(),
			contractChangedEvent(),
		]);

		expect(outOfOrder.contract?.status).toBe("paymentFailed");
		expect(outOfOrder.failedPayments.map((row) => row.stripeInvoiceId)).toEqual(
			["in_payment_failed"],
		);
		expect(outOfOrder.contract).toEqual(inOrder.contract);
		expect(outOfOrder.failedPayments).toEqual(inOrder.failedPayments);
	});
});
