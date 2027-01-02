import { describe, expect, it } from "vitest";
import type { TenantContract } from "../entity/TenantContract";
import type { TenantPayment } from "../entity/TenantPayment";
import {
	STRIPE_PRODUCT_KEY,
	type TenantStripeEvent,
} from "../entity/TenantStripeEvent";
import {
	InMemoryTenantCheckoutSessionRepository,
	InMemoryTenantContractRepository,
	InMemoryTenantPaymentRepository,
	InMemoryTenantStripeEventRepository,
} from "./testing/tenantContractInMemoryRepositories";
import { TenantStripeEventApply } from "./TenantStripeEventApply";

const day = (value: string) => `2026-${value}T00:00:00.000Z`;

const binding = {
	productKey: STRIPE_PRODUCT_KEY,
	tenantId: "tenant-a",
	subscriptionId: "sub_a",
};

const checkout = (createdAtIso: string): TenantStripeEvent => ({
	...binding,
	id: "evt_checkout",
	createdAtIso,
	type: "checkout.session.completed",
	customerId: "cus_a",
	stripeSessionId: "cs_a",
});

const paid = (createdAtIso: string): TenantStripeEvent => ({
	...binding,
	id: "evt_paid",
	createdAtIso,
	type: "invoice.paid",
	invoiceId: "in_paid",
	amountDueYen: 1100,
	periodStartIso: day("02-01"),
	periodEndIso: day("03-01"),
});

const failed = (createdAtIso: string): TenantStripeEvent => ({
	...binding,
	id: "evt_failed",
	createdAtIso,
	type: "invoice.payment_failed",
	invoiceId: "in_failed",
	amountDueYen: 1100,
});

const cancelRequested = (createdAtIso: string): TenantStripeEvent => ({
	...binding,
	id: "evt_updated",
	createdAtIso,
	type: "customer.subscription.updated",
	cancelAtPeriodEnd: true,
	currentPeriodEndIso: day("02-15"),
});

const deleted = (createdAtIso: string): TenantStripeEvent => ({
	...binding,
	id: "evt_deleted",
	createdAtIso,
	type: "customer.subscription.deleted",
	currentPeriodEndIso: day("02-01"),
});

const row = (
	stripeInvoiceId: string,
	result: TenantPayment["result"],
	occurredAtIso: string,
): TenantPayment => ({
	stripeInvoiceId,
	tenantId: "tenant-a",
	stripeSubscriptionId: "sub_a",
	result,
	amountIncludingTaxYen: 1100,
	occurredAtIso,
});

const activeContract: TenantContract = {
	tenantId: "tenant-a",
	planId: "standard",
	status: "active",
	currentPeriodStartIso: day("01-01"),
	currentPeriodEndIso: day("02-01"),
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	stripeCustomerId: "cus_a",
	stripeSubscriptionId: "sub_a",
	lastStripeEventAtIso: null,
};

const firstPayment = row("in_first", "succeeded", day("01-01"));
const earlierFailure = row("in_earlier", "failed", day("01-05"));

const paidStart = { contract: activeContract, rows: [firstPayment] };
const failedStart = {
	contract: {
		...activeContract,
		status: "paymentFailed" as const,
		stoppedAtIso: day("01-05"),
	},
	rows: [firstPayment, earlierFailure],
};
const awaitingStart = {
	contract: {
		...activeContract,
		status: "awaitingPayment" as const,
		currentPeriodStartIso: null,
		currentPeriodEndIso: null,
		stripeCustomerId: null,
		stripeSubscriptionId: null,
	},
	rows: [],
};

type Expected = {
	status: TenantContract["status"];
	currentPeriodEndIso: string | null;
	cancelRequestedAtIso: string | null;
	deletionScheduledAtIso: string | null;
	stoppedAtIso: string | null;
	rows: TenantPayment[];
};

const expected = (
	status: TenantContract["status"],
	currentPeriodEndIso: string | null,
	cancelRequestedAtIso: string | null,
	stoppedAtIso: string | null,
	rows: TenantPayment[],
): Expected => ({
	status,
	currentPeriodEndIso,
	cancelRequestedAtIso,
	deletionScheduledAtIso: status === "ended" ? day("05-02") : null,
	stoppedAtIso,
	rows,
});

const succeededAt = (value: string) => row("in_paid", "succeeded", day(value));
const failedAt = (value: string) => row("in_failed", "failed", day(value));

const cases: Array<{
	label: string;
	start: { contract: TenantContract; rows: TenantPayment[] };
	events: [TenantStripeEvent, TenantStripeEvent];
	expected: Expected;
}> = [
	{
		label: "payment failed then paid",
		start: paidStart,
		events: [failed(day("01-10")), paid(day("01-20"))],
		expected: expected("active", day("03-01"), null, day("01-10"), [
			firstPayment,
			failedAt("01-10"),
			succeededAt("01-20"),
		]),
	},
	{
		label: "paid then payment failed",
		start: paidStart,
		events: [paid(day("01-10")), failed(day("01-20"))],
		expected: expected("paymentFailed", day("03-01"), null, day("01-20"), [
			firstPayment,
			succeededAt("01-10"),
			failedAt("01-20"),
		]),
	},
	{
		label: "paid then cancel request",
		start: paidStart,
		events: [paid(day("01-10")), cancelRequested(day("01-20"))],
		expected: expected("cancelScheduled", day("02-15"), day("01-20"), null, [
			firstPayment,
			succeededAt("01-10"),
		]),
	},
	{
		label: "cancel request then paid",
		start: paidStart,
		events: [cancelRequested(day("01-10")), paid(day("01-20"))],
		expected: expected("cancelScheduled", day("03-01"), day("01-10"), null, [
			firstPayment,
			succeededAt("01-20"),
		]),
	},
	{
		label: "payment failed state, cancel request then paid",
		start: failedStart,
		events: [cancelRequested(day("01-10")), paid(day("01-20"))],
		expected: expected(
			"cancelScheduled",
			day("03-01"),
			day("01-10"),
			day("01-05"),
			[firstPayment, earlierFailure, succeededAt("01-20")],
		),
	},
	{
		label: "payment failed state, paid then cancel request",
		start: failedStart,
		events: [paid(day("01-10")), cancelRequested(day("01-20"))],
		expected: expected(
			"cancelScheduled",
			day("02-15"),
			day("01-20"),
			day("01-05"),
			[firstPayment, earlierFailure, succeededAt("01-10")],
		),
	},
	{
		label: "payment failed state, paid before the failure then cancel request",
		start: failedStart,
		events: [paid(day("01-03")), cancelRequested(day("01-20"))],
		expected: expected(
			"paymentFailed",
			day("02-15"),
			day("01-20"),
			day("01-05"),
			[firstPayment, succeededAt("01-03"), earlierFailure],
		),
	},
	{
		label: "cancel request then deletion",
		start: paidStart,
		events: [cancelRequested(day("01-10")), deleted(day("01-20"))],
		expected: expected("ended", day("02-01"), day("01-10"), day("01-20"), [
			firstPayment,
		]),
	},
	{
		label: "deletion then update",
		start: paidStart,
		events: [deleted(day("01-10")), cancelRequested(day("01-20"))],
		expected: expected("ended", day("02-01"), null, day("01-10"), [
			firstPayment,
		]),
	},
	{
		label: "checkout then paid",
		start: awaitingStart,
		events: [checkout(day("01-10")), paid(day("01-20"))],
		expected: expected("active", day("03-01"), null, null, [
			succeededAt("01-20"),
		]),
	},
	{
		label: "paid then checkout",
		start: awaitingStart,
		events: [paid(day("01-10")), checkout(day("01-20"))],
		expected: expected("active", day("03-01"), null, null, [
			succeededAt("01-10"),
		]),
	},
	{
		label: "checkout then payment failed",
		start: awaitingStart,
		events: [checkout(day("01-10")), failed(day("01-20"))],
		expected: expected("paymentFailed", null, null, day("01-20"), [
			failedAt("01-20"),
		]),
	},
	{
		label: "paid then deletion",
		start: paidStart,
		events: [paid(day("01-10")), deleted(day("01-20"))],
		expected: expected("ended", day("02-01"), null, day("01-20"), [
			firstPayment,
			succeededAt("01-10"),
		]),
	},
	{
		label: "deletion then paid",
		start: paidStart,
		events: [deleted(day("01-10")), paid(day("01-20"))],
		expected: expected("ended", day("02-01"), null, day("01-10"), [
			firstPayment,
			succeededAt("01-20"),
		]),
	},
	{
		label: "payment failed state, paid then deletion",
		start: failedStart,
		events: [paid(day("01-10")), deleted(day("01-20"))],
		expected: expected("ended", day("02-01"), null, day("01-20"), [
			firstPayment,
			earlierFailure,
			succeededAt("01-10"),
		]),
	},
	{
		label: "payment failed state, deletion then paid",
		start: failedStart,
		events: [deleted(day("01-10")), paid(day("01-20"))],
		expected: expected("ended", day("02-01"), null, day("01-05"), [
			firstPayment,
			earlierFailure,
			succeededAt("01-20"),
		]),
	},
	{
		label: "payment failed then deletion",
		start: paidStart,
		events: [failed(day("01-10")), deleted(day("01-20"))],
		expected: expected("ended", day("02-01"), null, day("01-10"), [
			firstPayment,
			failedAt("01-10"),
		]),
	},
	{
		label: "deletion then payment failed",
		start: paidStart,
		events: [deleted(day("01-10")), failed(day("01-20"))],
		expected: expected("ended", day("02-01"), null, day("01-10"), [
			firstPayment,
			failedAt("01-20"),
		]),
	},
	{
		label: "payment failed then cancel request",
		start: paidStart,
		events: [failed(day("01-10")), cancelRequested(day("01-20"))],
		expected: expected(
			"paymentFailed",
			day("02-15"),
			day("01-20"),
			day("01-10"),
			[firstPayment, failedAt("01-10")],
		),
	},
	{
		label: "cancel request then payment failed",
		start: paidStart,
		events: [cancelRequested(day("01-10")), failed(day("01-20"))],
		expected: expected(
			"paymentFailed",
			day("02-15"),
			day("01-10"),
			day("01-20"),
			[firstPayment, failedAt("01-20")],
		),
	},
];

const applyInOrder = async (
	start: { contract: TenantContract; rows: TenantPayment[] },
	events: TenantStripeEvent[],
) => {
	const contracts = new InMemoryTenantContractRepository([start.contract]);
	const payments = new InMemoryTenantPaymentRepository();
	for (const payment of start.rows) await payments.save(payment);
	const deps = {
		contracts,
		checkouts: new InMemoryTenantCheckoutSessionRepository(),
		payments,
		stripeEvents: new InMemoryTenantStripeEventRepository(),
		clock: { nowIso: () => day("01-25") },
	};
	const redeliveries: TenantStripeEvent[] = [];
	for (const event of events) {
		const result = await TenantStripeEventApply(deps, event);
		if (!result.applied && result.reason === "contractNotReady")
			redeliveries.push(event);
	}
	for (const event of redeliveries) await TenantStripeEventApply(deps, event);
	const contract = await contracts.findByTenantId("tenant-a");
	return {
		status: contract?.status,
		currentPeriodEndIso: contract?.currentPeriodEndIso,
		cancelRequestedAtIso: contract?.cancelRequestedAtIso,
		deletionScheduledAtIso: contract?.deletionScheduledAtIso,
		stoppedAtIso: contract?.stoppedAtIso ?? null,
		rows: [...payments.rows].sort((a, b) =>
			a.occurredAtIso.localeCompare(b.occurredAtIso),
		),
	};
};

describe("TenantStripeEventApply does not depend on the delivery order", () => {
	it.each(cases)("$label", async ({ start, events, expected }) => {
		const [earlier, later] = events;
		expect({
			created: await applyInOrder(start, [earlier, later]),
			reversed: await applyInOrder(start, [later, earlier]),
		}).toEqual({ created: expected, reversed: expected });
	});
});

const cancelAt = (id: string, createdAtIso: string): TenantStripeEvent => ({
	...binding,
	id,
	createdAtIso,
	type: "customer.subscription.updated",
	cancelAtPeriodEnd: true,
	currentPeriodEndIso: day("02-15"),
});

const resumeAt = (id: string, createdAtIso: string): TenantStripeEvent => ({
	...binding,
	id,
	createdAtIso,
	type: "customer.subscription.updated",
	cancelAtPeriodEnd: false,
	currentPeriodEndIso: day("02-15"),
});

const orders = <T>(items: T[]): T[][] =>
	items.length <= 1
		? [items]
		: items.flatMap((item, index) =>
				orders([...items.slice(0, index), ...items.slice(index + 1)]).map(
					(rest) => [item, ...rest],
				),
			);

describe("the cancellation request time does not depend on the delivery order", () => {
	const sequences = [
		{
			label: "two cancel requests keep the earliest",
			events: [
				cancelAt("evt_c1", day("01-10")),
				cancelAt("evt_c2", day("01-20")),
			],
			expected: day("01-10"),
		},
		{
			label: "cancel, resume, cancel starts a new request",
			events: [
				cancelAt("evt_c1", day("01-10")),
				resumeAt("evt_r", day("01-15")),
				cancelAt("evt_c3", day("01-20")),
			],
			expected: day("01-20"),
		},
		{
			label:
				"cancel, resume, cancel, cancel keeps the earliest request after the resume",
			events: [
				cancelAt("evt_c1", day("01-10")),
				resumeAt("evt_r", day("01-15")),
				cancelAt("evt_c3", day("01-20")),
				cancelAt("evt_c4", day("01-25")),
			],
			expected: day("01-20"),
		},
		{
			label: "cancel, resume, then an older cancel is ignored",
			events: [
				cancelAt("evt_c1", day("01-10")),
				resumeAt("evt_r", day("01-15")),
				cancelAt("evt_c0", day("01-05")),
			],
			expected: null,
		},
	];
	it.each(sequences)(
		"$label in every delivery order",
		async ({ events, expected }) => {
			for (const order of orders(events)) {
				const result = await applyInOrder(
					{ contract: activeContract, rows: [] },
					order,
				);
				expect(result.cancelRequestedAtIso ?? null).toBe(expected);
			}
		},
	);
});

describe("a late cancel request does not change the kept request time after a deletion", () => {
	const earlier = day("01-05");
	const starts = [
		{ label: "active", contract: activeContract, expected: day("01-10") },
		{
			label: "paymentFailed",
			contract: { ...activeContract, status: "paymentFailed" as const },
			expected: day("01-10"),
		},
		{
			label: "cancelScheduled",
			contract: {
				...activeContract,
				status: "cancelScheduled" as const,
				cancelRequestedAtIso: earlier,
				cancelRequestTimesIso: [earlier],
			},
			expected: earlier,
		},
		{
			label: "cancelScheduled stored with a request time but no request list",
			contract: {
				...activeContract,
				status: "cancelScheduled" as const,
				cancelRequestedAtIso: earlier,
			},
			expected: earlier,
		},
	];
	it.each(starts)(
		"keeps the earliest request from $label in every delivery order",
		async ({ contract, expected }) => {
			const events = [
				cancelAt("evt_c1", day("01-10")),
				cancelAt("evt_c2", day("01-20")),
				deleted(day("01-25")),
			];
			for (const order of orders(events)) {
				const result = await applyInOrder({ contract, rows: [] }, order);
				expect(result.status).toBe("ended");
				expect(result.cancelRequestedAtIso).toBe(expected);
			}
		},
	);
});

describe("an invoice that arrives before its reopening checkout", () => {
	const endedContract: TenantContract = {
		...activeContract,
		status: "ended",
		currentPeriodEndIso: day("02-01"),
		deletionScheduledAtIso: day("02-10"),
	};
	const reopenCheckout: TenantStripeEvent = {
		...checkout(day("01-23")),
		id: "evt_reopen_checkout",
		subscriptionId: "sub_new",
		stripeSessionId: "cs_new",
	};
	const reopenFailure: TenantStripeEvent = {
		...failed(day("01-24")),
		id: "evt_reopen_failed",
		subscriptionId: "sub_new",
		invoiceId: "in_new_failed",
	};
	it("ends the same way in both delivery orders and writes its payment row", async () => {
		const start = { contract: endedContract, rows: [] };
		const created = await applyInOrder(start, [reopenCheckout, reopenFailure]);
		const reversed = await applyInOrder(start, [reopenFailure, reopenCheckout]);
		expect(reversed).toEqual(created);
		expect(created.rows.map((row) => row.stripeInvoiceId)).toEqual([
			"in_new_failed",
		]);
		expect(created.status).toBe("paymentFailed");
	});
});
