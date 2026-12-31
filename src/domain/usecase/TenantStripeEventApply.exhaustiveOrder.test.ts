import { describe, expect, it } from "vitest";
import type {
	TenantContract,
	TenantContractStatus,
} from "../entity/TenantContract";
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

const nowIso = "2026-02-01T00:00:00.000Z";
const periodStartIso = "2026-01-01T00:00:00.000Z";
const periodEndIso = "2026-02-01T00:00:00.000Z";
const at = (second: number) =>
	`2026-01-02T00:00:${String(second).padStart(2, "0")}.000Z`;

const contractOf = (
	status: TenantContractStatus,
	overrides: Partial<TenantContract> = {},
): TenantContract => ({
	tenantId: "tenant-a",
	planId: "standard",
	status,
	currentPeriodStartIso: periodStartIso,
	currentPeriodEndIso: periodEndIso,
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	stripeCustomerId: "cus_a",
	stripeSubscriptionId: "sub_a",
	lastStripeEventAtIso: null,
	...overrides,
});

const invoicePaid = (id: string, createdAtIso: string): TenantStripeEvent => ({
	id,
	createdAtIso,
	type: "invoice.paid",
	productKey: STRIPE_PRODUCT_KEY,
	tenantId: "tenant-a",
	subscriptionId: "sub_a",
	invoiceId: `in_${id}`,
	amountDueYen: 1100,
	periodStartIso: "2026-02-01T00:00:00.000Z",
	periodEndIso: "2026-03-01T00:00:00.000Z",
});

const invoicePaymentFailed = (
	id: string,
	createdAtIso: string,
): TenantStripeEvent => ({
	id,
	createdAtIso,
	type: "invoice.payment_failed",
	productKey: STRIPE_PRODUCT_KEY,
	tenantId: "tenant-a",
	subscriptionId: "sub_a",
	invoiceId: `in_${id}`,
	amountDueYen: 1100,
});

const subscriptionUpdated = (
	id: string,
	createdAtIso: string,
	cancelAtPeriodEnd: boolean,
): TenantStripeEvent => ({
	id,
	createdAtIso,
	type: "customer.subscription.updated",
	productKey: STRIPE_PRODUCT_KEY,
	tenantId: "tenant-a",
	subscriptionId: "sub_a",
	cancelAtPeriodEnd,
	currentPeriodEndIso: periodEndIso,
});

const subscriptionDeleted = (
	id: string,
	createdAtIso: string,
): TenantStripeEvent => ({
	id,
	createdAtIso,
	type: "customer.subscription.deleted",
	productKey: STRIPE_PRODUCT_KEY,
	tenantId: "tenant-a",
	subscriptionId: "sub_a",
	currentPeriodEndIso: periodEndIso,
});

type EventKind = [
	string,
	(id: number, createdAtIso: string) => TenantStripeEvent,
];

const kinds: EventKind[] = [
	["paid", (id, createdAtIso) => invoicePaid(`p${id}`, createdAtIso)],
	[
		"failed",
		(id, createdAtIso) => invoicePaymentFailed(`f${id}`, createdAtIso),
	],
	[
		"cancel",
		(id, createdAtIso) => subscriptionUpdated(`c${id}`, createdAtIso, true),
	],
	[
		"resume",
		(id, createdAtIso) => subscriptionUpdated(`r${id}`, createdAtIso, false),
	],
	[
		"deleted",
		(id, createdAtIso) => subscriptionDeleted(`d${id}`, createdAtIso),
	],
];

const permutations = <T>(items: T[]): T[][] =>
	items.length < 2
		? [items]
		: items.flatMap((item, index) =>
				permutations([...items.slice(0, index), ...items.slice(index + 1)]).map(
					(rest) => [item, ...rest],
				),
			);

const startStates: Array<{ label: string; contract: TenantContract }> = [
	{ label: "active", contract: contractOf("active") },
	{ label: "paymentFailed", contract: contractOf("paymentFailed") },
	{
		label: "cancelScheduled",
		contract: contractOf("cancelScheduled", {
			cancelRequestedAtIso: "2026-01-01T12:00:00.000Z",
		}),
	},
];

// Runs the events in the given order against a fresh contract and returns the
// observable outcome: the status, the period end, the cancellation request time,
// the deletion date and the payment rows.
const outcomeOf = async (
	start: TenantContract,
	events: TenantStripeEvent[],
): Promise<string> => {
	const contracts = new InMemoryTenantContractRepository([start]);
	const payments = new InMemoryTenantPaymentRepository();
	const deps = {
		contracts,
		checkouts: new InMemoryTenantCheckoutSessionRepository(),
		payments,
		stripeEvents: new InMemoryTenantStripeEventRepository(),
		clock: { nowIso: () => nowIso },
	};
	for (const event of events) await TenantStripeEventApply(deps, event);
	const contract = await contracts.findByTenantId("tenant-a");
	return JSON.stringify({
		status: contract?.status,
		currentPeriodEndIso: contract?.currentPeriodEndIso,
		cancelRequestedAtIso: contract?.cancelRequestedAtIso,
		deletionScheduledAtIso: contract?.deletionScheduledAtIso,
		payments: payments.rows
			.map((row) => `${row.stripeInvoiceId}:${row.result}`)
			.sort(),
	});
};

describe("three events of any kind give the same outcome in every delivery order", () => {
	it.each(startStates)(
		"from $label, every combination and order of three events matches the created order",
		async ({ contract }) => {
			for (const [name, make] of kinds) {
				for (const [otherName, otherMake] of kinds) {
					for (const [thirdName, thirdMake] of kinds) {
						const names = [name, otherName, thirdName];
						if (names.slice(0, 2).includes("deleted")) continue;
						const created = [
							make(1, at(1)),
							otherMake(2, at(2)),
							thirdMake(3, at(3)),
						];
						const want = await outcomeOf(contract, created);
						for (const order of permutations([0, 1, 2])) {
							const got = await outcomeOf(
								contract,
								order.map((index) => created[index]),
							);
							expect(
								got,
								`created ${names.join(",")} delivered ${order
									.map((index) => names[index])
									.join(",")}`,
							).toBe(want);
						}
					}
				}
			}
		},
		600_000,
	);
});
