import { describe, expect, it } from "vitest";
import type {
	TenantContract,
	TenantContractStatus,
} from "../entity/TenantContract";
import {
	STRIPE_PRODUCT_KEY,
	type TenantStripeEvent,
} from "../entity/TenantStripeEvent";
import type { TenantAuditAction } from "../entity/TenantAuditLog";
import {
	InMemoryTenantCheckoutSessionRepository,
	InMemoryTenantContractRepository,
	InMemoryTenantPaymentRepository,
	InMemoryTenantStripeEventRepository,
} from "./testing/tenantContractInMemoryRepositories";
import { TenantStripeEventApply } from "./TenantStripeEventApply";

const nowIso = "2026-02-01T00:00:00.000Z";
const periodEndIso = "2026-02-01T00:00:00.000Z";

const contractOf = (status: TenantContractStatus): TenantContract => ({
	tenantId: "tenant-a",
	planId: "standard",
	status,
	currentPeriodStartIso: "2026-01-01T00:00:00.000Z",
	currentPeriodEndIso: periodEndIso,
	cancelRequestedAtIso: null,
	deletionScheduledAtIso:
		status === "ended" ? "2026-05-02T00:00:00.000Z" : null,
	stripeCustomerId: "cus_a",
	stripeSubscriptionId: {
		awaitingPayment: null,
		active: "sub_a",
		paymentFailed: "sub_a",
		cancelScheduled: "sub_a",
		ended: "sub_ended",
	}[status],
	lastStripeEventAtIso: null,
});

const binding = {
	productKey: STRIPE_PRODUCT_KEY,
	tenantId: "tenant-a",
	subscriptionId: "sub_a",
};

const checkoutCompleted: TenantStripeEvent = {
	id: "evt_checkout",
	createdAtIso: nowIso,
	type: "checkout.session.completed",
	customerId: "cus_a",
	...binding,
};

const invoicePaid: TenantStripeEvent = {
	id: "evt_paid",
	createdAtIso: nowIso,
	type: "invoice.paid",
	...binding,
	invoiceId: "in_paid",
	amountDueYen: 1100,
	periodStartIso: "2026-02-01T00:00:00.000Z",
	periodEndIso: "2026-03-01T00:00:00.000Z",
};

const invoicePaymentFailed: TenantStripeEvent = {
	id: "evt_failed",
	createdAtIso: nowIso,
	type: "invoice.payment_failed",
	...binding,
	invoiceId: "in_failed",
	amountDueYen: 1100,
};

const subscriptionUpdated = (
	cancelAtPeriodEnd: boolean,
): TenantStripeEvent => ({
	id: `evt_updated_${cancelAtPeriodEnd}`,
	createdAtIso: nowIso,
	type: "customer.subscription.updated",
	...binding,
	cancelAtPeriodEnd,
	currentPeriodEndIso: periodEndIso,
});

const subscriptionDeleted: TenantStripeEvent = {
	id: "evt_deleted",
	createdAtIso: nowIso,
	type: "customer.subscription.deleted",
	...binding,
	currentPeriodEndIso: periodEndIso,
};

describe("TenantStripeEventApply records the contract change it applies", () => {
	it.each<{
		label: string;
		status: TenantContractStatus;
		event: TenantStripeEvent;
		expected: TenantAuditAction[];
	}>([
		{
			label: "checkout completion starts the contract",
			status: "awaitingPayment",
			event: checkoutCompleted,
			expected: ["contractStart"],
		},
		{
			label: "checkout completion reopens an ended contract",
			status: "ended",
			event: checkoutCompleted,
			expected: ["contractStart"],
		},
		{
			label: "a failed invoice records the payment failure",
			status: "active",
			event: invoicePaymentFailed,
			expected: ["contractPaymentFailed"],
		},
		{
			label: "a further failed invoice records again",
			status: "paymentFailed",
			event: invoicePaymentFailed,
			expected: ["contractPaymentFailed"],
		},
		{
			label: "cancel at period end schedules the cancellation",
			status: "active",
			event: subscriptionUpdated(true),
			expected: ["contractCancel"],
		},
		{
			label: "clearing cancel at period end withdraws it",
			status: "cancelScheduled",
			event: subscriptionUpdated(false),
			expected: ["contractWithdraw"],
		},
		{
			label: "a deleted subscription ends the contract",
			status: "active",
			event: subscriptionDeleted,
			expected: ["contractEnd"],
		},
		{
			label: "a paid invoice on an active contract records nothing",
			status: "active",
			event: invoicePaid,
			expected: [],
		},
		{
			label: "an unchanged subscription update records nothing",
			status: "active",
			event: subscriptionUpdated(false),
			expected: [],
		},
	])("$label", async ({ status, event, expected }) => {
		const changes: Array<{ tenantId: string; action: TenantAuditAction }> = [];
		await TenantStripeEventApply(
			{
				contracts: new InMemoryTenantContractRepository([contractOf(status)]),
				checkouts: new InMemoryTenantCheckoutSessionRepository(),
				payments: new InMemoryTenantPaymentRepository(),
				stripeEvents: new InMemoryTenantStripeEventRepository(),
				clock: { nowIso: () => nowIso },
				recordContractChange: async (change) => {
					changes.push(change);
				},
			},
			event,
		);
		expect(changes.map((change) => change.action)).toEqual(expected);
		expect(changes.every((change) => change.tenantId === "tenant-a")).toBe(
			true,
		);
	});
});
