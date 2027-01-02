import { describe, expect, it } from "vitest";
import { parseStripeWebhookEvent } from "./stripeWebhookEventParse";

const base = { id: "evt_1", created: 1_767_225_600 };

describe("parseStripeWebhookEvent", () => {
	it("maps checkout.session.completed to the customer, subscription and tenant", () => {
		expect(
			parseStripeWebhookEvent({
				...base,
				type: "checkout.session.completed",
				data: {
					object: {
						id: "cs_a",
						client_reference_id: "tenant-a",
						customer: "cus_a",
						subscription: "sub_a",
					},
				},
			}),
		).toEqual({
			id: "evt_1",
			createdAtIso: "2026-01-01T00:00:00.000Z",
			type: "checkout.session.completed",
			productKey: null,
			tenantId: null,
			customerId: "cus_a",
			stripeSessionId: "cs_a",
			subscriptionId: "sub_a",
		});
	});

	it("maps invoice.paid to the invoice, amount and the period on its first line", () => {
		expect(
			parseStripeWebhookEvent({
				...base,
				type: "invoice.paid",
				data: {
					object: {
						id: "in_1",
						customer: "cus_a",
						amount_due: 1100,
						parent: {
							type: "subscription_details",
							subscription_details: { subscription: "sub_a" },
						},
						lines: {
							data: [{ period: { start: 1_769_904_000, end: 1_772_323_200 } }],
						},
					},
				},
			}),
		).toEqual({
			id: "evt_1",
			createdAtIso: "2026-01-01T00:00:00.000Z",
			type: "invoice.paid",
			subscriptionId: "sub_a",
			productKey: null,
			tenantId: null,
			invoiceId: "in_1",
			amountDueYen: 1100,
			periodStartIso: "2026-02-01T00:00:00.000Z",
			periodEndIso: "2026-03-01T00:00:00.000Z",
		});
	});

	it("maps invoice.payment_failed to the invoice and amount", () => {
		expect(
			parseStripeWebhookEvent({
				...base,
				type: "invoice.payment_failed",
				data: {
					object: {
						id: "in_2",
						customer: "cus_a",
						amount_due: 1100,
						parent: {
							type: "subscription_details",
							subscription_details: { subscription: "sub_a" },
						},
					},
				},
			}),
		).toEqual({
			id: "evt_1",
			createdAtIso: "2026-01-01T00:00:00.000Z",
			type: "invoice.payment_failed",
			subscriptionId: "sub_a",
			productKey: null,
			tenantId: null,
			invoiceId: "in_2",
			amountDueYen: 1100,
		});
	});

	it.each([
		[
			"customer.subscription.updated",
			true,
			1_772_323_200,
			"2026-03-01T00:00:00.000Z",
		],
		["customer.subscription.updated", false, null, null],
	] as const)(
		"maps %s with cancel_at_period_end %s and period end %s",
		(type, cancelAtPeriodEnd, periodEnd, expectedEnd) => {
			expect(
				parseStripeWebhookEvent({
					...base,
					type,
					data: {
						object: {
							id: "sub_a",
							customer: "cus_a",
							cancel_at_period_end: cancelAtPeriodEnd,
							current_period_end: periodEnd,
						},
					},
				}),
			).toEqual({
				id: "evt_1",
				createdAtIso: "2026-01-01T00:00:00.000Z",
				type: "customer.subscription.updated",
				productKey: null,
				tenantId: null,
				subscriptionId: "sub_a",
				cancelAtPeriodEnd,
				currentPeriodEndIso: expectedEnd,
			});
		},
	);

	it.each([
		["customer.subscription.updated", true],
		["customer.subscription.deleted", undefined],
	] as const)(
		"reads the period end from subscription items for %s",
		(type, cancelAtPeriodEnd) => {
			const parsed = parseStripeWebhookEvent({
				...base,
				type,
				data: {
					object: {
						id: "sub_items",
						customer: "cus_a",
						...(cancelAtPeriodEnd === undefined
							? {}
							: { cancel_at_period_end: cancelAtPeriodEnd }),
						items: { data: [{ current_period_end: 1_772_323_200 }] },
					},
				},
			});
			expect(parsed).toMatchObject({
				type,
				subscriptionId: "sub_items",
				currentPeriodEndIso: "2026-03-01T00:00:00.000Z",
			});
		},
	);

	it("maps customer.subscription.deleted to the subscription and its period end", () => {
		expect(
			parseStripeWebhookEvent({
				...base,
				type: "customer.subscription.deleted",
				data: {
					object: {
						id: "sub_a",
						customer: "cus_a",
						current_period_end: 1_772_323_200,
					},
				},
			}),
		).toEqual({
			id: "evt_1",
			createdAtIso: "2026-01-01T00:00:00.000Z",
			type: "customer.subscription.deleted",
			productKey: null,
			tenantId: null,
			subscriptionId: "sub_a",
			currentPeriodEndIso: "2026-03-01T00:00:00.000Z",
		});
	});

	it("reads the subscription, product and tenant of an invoice from its parent subscription details", () => {
		expect(
			parseStripeWebhookEvent({
				id: "evt_inv",
				created: 1769904000,
				type: "invoice.paid",
				data: {
					object: {
						id: "in_1",
						customer: "cus_a",
						amount_due: 1100,
						parent: {
							type: "subscription_details",
							subscription_details: {
								subscription: "sub_a",
								metadata: {
									product: "meeting-facilitator",
									tenant_id: "tenant-a",
								},
							},
						},
						lines: {
							data: [{ period: { start: 1769904000, end: 1772323200 } }],
						},
					},
				},
			}),
		).toMatchObject({
			type: "invoice.paid",
			subscriptionId: "sub_a",
			productKey: "meeting-facilitator",
			tenantId: "tenant-a",
		});
	});

	it("reads the product and tenant of a checkout session from its metadata", () => {
		expect(
			parseStripeWebhookEvent({
				id: "evt_co",
				created: 1769904000,
				type: "checkout.session.completed",
				data: {
					object: {
						id: "cs_1",
						customer: "cus_a",
						subscription: "sub_a",
						metadata: { product: "meeting-facilitator", tenant_id: "tenant-a" },
					},
				},
			}),
		).toMatchObject({
			type: "checkout.session.completed",
			customerId: "cus_a",
			subscriptionId: "sub_a",
			productKey: "meeting-facilitator",
			tenantId: "tenant-a",
		});
	});

	it("maps any other event type to unhandled", () => {
		expect(
			parseStripeWebhookEvent({
				...base,
				type: "charge.refunded",
				data: { object: {} },
			}),
		).toEqual({
			id: "evt_1",
			createdAtIso: "2026-01-01T00:00:00.000Z",
			type: "unhandled",
		});
	});

	it.each([
		["a non-object body", "evt"],
		[
			"a missing id",
			{ type: "invoice.paid", created: 1, data: { object: {} } },
		],
		[
			"a missing data object",
			{ id: "evt_1", type: "invoice.paid", created: 1 },
		],
		[
			"an invoice.paid whose subscription details name no subscription",
			{
				id: "evt_1",
				type: "invoice.paid",
				created: 1,
				data: {
					object: {
						id: "in_1",
						amount_due: 1,
						parent: { type: "subscription_details", subscription_details: {} },
						lines: { data: [{ period: { start: 1, end: 2 } }] },
					},
				},
			},
		],
	])("throws for %s", (_label, raw) => {
		expect(() => parseStripeWebhookEvent(raw)).toThrow(
			"stripeWebhookEventInvalid",
		);
	});
});
