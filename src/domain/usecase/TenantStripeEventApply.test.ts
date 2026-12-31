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

const checkoutCompleted = (
	id: string,
	createdAtIso: string,
): TenantStripeEvent => ({
	id,
	createdAtIso,
	type: "checkout.session.completed",
	productKey: STRIPE_PRODUCT_KEY,
	tenantId: "tenant-a",
	customerId: "cus_a",
	stripeSessionId: "cs_a",
	subscriptionId: "sub_a",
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

const setup = (contracts: TenantContract[]) => {
	const contractRepository = new InMemoryTenantContractRepository(contracts);
	const paymentRepository = new InMemoryTenantPaymentRepository();
	const eventRepository = new InMemoryTenantStripeEventRepository();
	const deps = {
		contracts: contractRepository,
		checkouts: new InMemoryTenantCheckoutSessionRepository(),
		payments: paymentRepository,
		stripeEvents: eventRepository,
		clock: { nowIso: () => nowIso },
	};
	return { contractRepository, paymentRepository, eventRepository, deps };
};

describe("TenantStripeEventApply transitions", () => {
	it.each([
		[
			"awaitingPayment",
			invoicePaid("evt_1", "2026-01-02T00:00:00.000Z"),
			"active",
		],
		[
			"awaitingPayment",
			invoicePaymentFailed("evt_1", "2026-01-02T00:00:00.000Z"),
			"awaitingPayment",
		],
		[
			"active",
			invoicePaymentFailed("evt_1", "2026-01-02T00:00:00.000Z"),
			"paymentFailed",
		],
		[
			"paymentFailed",
			invoicePaid("evt_1", "2026-01-02T00:00:00.000Z"),
			"active",
		],
		[
			"active",
			subscriptionUpdated("evt_1", "2026-01-02T00:00:00.000Z", true),
			"cancelScheduled",
		],
		[
			"cancelScheduled",
			subscriptionUpdated("evt_1", "2026-01-02T00:00:00.000Z", false),
			"active",
		],
		[
			"cancelScheduled",
			invoicePaid("evt_1", "2026-01-02T00:00:00.000Z"),
			"cancelScheduled",
		],
		[
			"active",
			subscriptionDeleted("evt_1", "2026-01-02T00:00:00.000Z"),
			"ended",
		],
		[
			"cancelScheduled",
			subscriptionDeleted("evt_1", "2026-01-02T00:00:00.000Z"),
			"ended",
		],
		["ended", invoicePaid("evt_1", "2026-01-02T00:00:00.000Z"), "ended"],
	] as const)("moves %s with %j to %s", async (from, event, expected) => {
		const { contractRepository, deps } = setup([contractOf(from)]);
		expect(await TenantStripeEventApply(deps, event)).toEqual({
			applied: true,
		});
		expect((await contractRepository.findByTenantId("tenant-a"))?.status).toBe(
			expected,
		);
	});

	it("binds an awaiting contract to the subscription and customer of its completed checkout", async () => {
		const { contractRepository, deps } = setup([
			contractOf("awaitingPayment", {
				stripeCustomerId: null,
				stripeSubscriptionId: null,
			}),
		]);
		expect(
			await TenantStripeEventApply(
				deps,
				checkoutCompleted("evt_1", "2026-01-02T00:00:00.000Z"),
			),
		).toEqual({ applied: true });
		expect(await contractRepository.findByTenantId("tenant-a")).toMatchObject({
			status: "active",
			stripeCustomerId: "cus_a",
			stripeSubscriptionId: "sub_a",
		});
	});

	it("sets the cancellation time when the subscription is set to end at the period end", async () => {
		const { contractRepository, deps } = setup([contractOf("active")]);
		await TenantStripeEventApply(
			deps,
			subscriptionUpdated("evt_1", "2026-01-02T00:00:00.000Z", true),
		);
		expect(
			(await contractRepository.findByTenantId("tenant-a"))
				?.cancelRequestedAtIso,
		).toBe("2026-01-02T00:00:00.000Z");
	});

	it("clears the cancellation time when the cancellation is withdrawn", async () => {
		const { contractRepository, deps } = setup([
			contractOf("cancelScheduled", {
				cancelRequestedAtIso: "2026-01-20T00:00:00.000Z",
			}),
		]);
		await TenantStripeEventApply(
			deps,
			subscriptionUpdated("evt_1", "2026-01-21T00:00:00.000Z", false),
		);
		expect(
			(await contractRepository.findByTenantId("tenant-a"))
				?.cancelRequestedAtIso,
		).toBeNull();
	});

	it("sets the deletion date to 90 days after the end of the period", async () => {
		const { contractRepository, deps } = setup([contractOf("cancelScheduled")]);
		await TenantStripeEventApply(
			deps,
			subscriptionDeleted("evt_1", "2026-02-01T00:00:01.000Z"),
		);
		const contract = await contractRepository.findByTenantId("tenant-a");
		expect(contract?.deletionScheduledAtIso).toBe("2026-05-02T00:00:00.000Z");
	});

	it("keeps the first deletion date when a later deletion event arrives for an ended contract", async () => {
		const { contractRepository, deps } = setup([
			contractOf("ended", {
				deletionScheduledAtIso: "2026-05-02T00:00:00.000Z",
			}),
		]);
		await TenantStripeEventApply(
			deps,
			subscriptionDeleted("evt_2", "2026-02-02T00:00:00.000Z"),
		);
		expect(
			(await contractRepository.findByTenantId("tenant-a"))
				?.deletionScheduledAtIso,
		).toBe("2026-05-02T00:00:00.000Z");
	});

	it("throws when a deletion has no period end to count the 90 days from", async () => {
		const { deps } = setup([
			contractOf("active", { currentPeriodEndIso: null }),
		]);
		await expect(
			TenantStripeEventApply(deps, {
				...subscriptionDeleted("evt_1", "2026-02-01T00:00:00.000Z"),
				currentPeriodEndIso: null,
			}),
		).rejects.toThrow("tenantContractPeriodEndMissing");
	});
});

describe("TenantStripeEventApply payments", () => {
	it("records a successful payment and a failed payment with the invoice id and amount", async () => {
		const { paymentRepository, deps } = setup([contractOf("active")]);
		await TenantStripeEventApply(
			deps,
			invoicePaid("evt_1", "2026-01-02T00:00:00.000Z"),
		);
		await TenantStripeEventApply(
			deps,
			invoicePaymentFailed("evt_2", "2026-01-03T00:00:00.000Z"),
		);
		expect(paymentRepository.rows).toEqual([
			{
				stripeInvoiceId: "in_evt_1",
				tenantId: "tenant-a",
				stripeSubscriptionId: "sub_a",
				result: "succeeded",
				amountIncludingTaxYen: 1100,
				occurredAtIso: "2026-01-02T00:00:00.000Z",
			},
			{
				stripeInvoiceId: "in_evt_2",
				tenantId: "tenant-a",
				stripeSubscriptionId: "sub_a",
				result: "failed",
				amountIncludingTaxYen: 1100,
				occurredAtIso: "2026-01-03T00:00:00.000Z",
			},
		]);
	});

	it("sets the current period from the paid invoice", async () => {
		const { contractRepository, deps } = setup([
			contractOf("awaitingPayment", {
				currentPeriodStartIso: null,
				currentPeriodEndIso: null,
			}),
		]);
		await TenantStripeEventApply(
			deps,
			invoicePaid("evt_1", "2026-01-02T00:00:00.000Z"),
		);
		const contract = await contractRepository.findByTenantId("tenant-a");
		expect(contract?.currentPeriodStartIso).toBe("2026-02-01T00:00:00.000Z");
		expect(contract?.currentPeriodEndIso).toBe("2026-03-01T00:00:00.000Z");
	});

	it("records the payment of an invoice for another subscription without changing the contract", async () => {
		const { contractRepository, paymentRepository, deps } = setup([
			contractOf("active"),
		]);
		await TenantStripeEventApply(deps, {
			id: "evt_other",
			createdAtIso: "2026-01-02T00:00:00.000Z",
			type: "invoice.paid",
			productKey: STRIPE_PRODUCT_KEY,
			tenantId: "tenant-a",
			subscriptionId: "sub_old",
			invoiceId: "in_other",
			amountDueYen: 1100,
		});
		expect(paymentRepository.rows).toEqual([
			{
				stripeInvoiceId: "in_other",
				tenantId: "tenant-a",
				stripeSubscriptionId: "sub_old",
				result: "succeeded",
				amountIncludingTaxYen: 1100,
				occurredAtIso: "2026-01-02T00:00:00.000Z",
			},
		]);
		expect(await contractRepository.findByTenantId("tenant-a")).toEqual(
			contractOf("active"),
		);
	});

	it("does not let an invoice of another subscription decide the bound subscription's state", async () => {
		const { contractRepository, paymentRepository, deps } = setup([
			contractOf("paymentFailed"),
		]);
		paymentRepository.rows.push({
			stripeInvoiceId: "in_a_first",
			tenantId: "tenant-a",
			result: "failed",
			amountIncludingTaxYen: 1100,
			occurredAtIso: "2026-01-02T00:00:00.000Z",
		});
		await TenantStripeEventApply(deps, {
			id: "evt_other_failed",
			createdAtIso: "2026-01-04T00:00:00.000Z",
			type: "invoice.payment_failed",
			productKey: STRIPE_PRODUCT_KEY,
			tenantId: "tenant-a",
			subscriptionId: "sub_old",
			invoiceId: "in_other_failed",
			amountDueYen: 1100,
		});
		await TenantStripeEventApply(
			deps,
			invoicePaid("evt_paid", "2026-01-03T00:00:00.000Z"),
		);
		expect((await contractRepository.findByTenantId("tenant-a"))?.status).toBe(
			"active",
		);
	});

	it("answers an invoice of another subscription with a retry while the contract is ended", async () => {
		const { paymentRepository, eventRepository, deps } = setup([
			contractOf("ended"),
		]);
		expect(
			await TenantStripeEventApply(deps, {
				id: "evt_old_failed",
				createdAtIso: "2026-01-02T00:00:00.000Z",
				type: "invoice.payment_failed",
				productKey: STRIPE_PRODUCT_KEY,
				tenantId: "tenant-a",
				subscriptionId: "sub_new",
				invoiceId: "in_new",
				amountDueYen: 1100,
			}),
		).toEqual({ applied: false, reason: "contractNotReady" });
		expect(paymentRepository.rows).toEqual([]);
		expect(await eventRepository.hasProcessed("evt_old_failed")).toBe(false);
	});

	it("leaves an event unprocessed when a same-second rival write wins the race, so Stripe redelivers it", async () => {
		const at = "2026-01-05T00:00:00.000Z";
		class RivalWinsRace extends InMemoryTenantContractRepository {
			async saveIfLastStripeEventIs(
				contract: TenantContract,
				expectedLastStripeEventAtIso: string | null,
			) {
				await this.save(contractOf("active", { lastStripeEventAtIso: at }));
				return super.saveIfLastStripeEventIs(
					contract,
					expectedLastStripeEventAtIso,
				);
			}
		}
		const { eventRepository, deps } = setup([contractOf("active")]);
		const contracts = new RivalWinsRace([contractOf("active")]);
		const result = await TenantStripeEventApply(
			{ ...deps, contracts },
			invoicePaymentFailed("evt_race", at),
		);
		expect(result).toEqual({ applied: false, reason: "concurrentUpdate" });
		expect(await eventRepository.hasProcessed("evt_race")).toBe(false);
	});

	it("keeps awaitingPayment and records the failure when the first card payment is declined", async () => {
		const { contractRepository, paymentRepository, deps } = setup([
			contractOf("awaitingPayment"),
		]);
		await TenantStripeEventApply(
			deps,
			invoicePaymentFailed("evt_1", "2026-01-02T00:00:00.000Z"),
		);
		expect((await contractRepository.findByTenantId("tenant-a"))?.status).toBe(
			"awaitingPayment",
		);
		expect(paymentRepository.rows.map((row) => row.result)).toEqual(["failed"]);
	});
});

describe("TenantStripeEventApply idempotency and ordering", () => {
	it("changes nothing when the same event id arrives a second time", async () => {
		const { contractRepository, paymentRepository, deps } = setup([
			contractOf("awaitingPayment"),
		]);
		const event = invoicePaid("evt_1", "2026-01-02T00:00:00.000Z");
		expect(await TenantStripeEventApply(deps, event)).toEqual({
			applied: true,
		});
		const afterFirst = structuredClone(
			await contractRepository.findByTenantId("tenant-a"),
		);
		const paymentsAfterFirst = structuredClone(paymentRepository.rows);
		expect(await TenantStripeEventApply(deps, event)).toEqual({
			applied: false,
			reason: "alreadyProcessed",
		});
		expect(await contractRepository.findByTenantId("tenant-a")).toEqual(
			afterFirst,
		);
		expect(paymentRepository.rows).toEqual(paymentsAfterFirst);
	});

	it("does not move the state back when an older notification arrives later", async () => {
		const { contractRepository, eventRepository, paymentRepository, deps } =
			setup([
				contractOf("active", {
					lastStripeEventAtIso: "2026-01-10T00:00:00.000Z",
				}),
			]);
		await paymentRepository.save({
			stripeInvoiceId: "in_evt_later",
			tenantId: "tenant-a",
			stripeSubscriptionId: "sub_a",
			result: "succeeded",
			amountIncludingTaxYen: 1100,
			occurredAtIso: "2026-01-08T00:00:00.000Z",
		});
		expect(
			await TenantStripeEventApply(
				deps,
				invoicePaymentFailed("evt_old", "2026-01-05T00:00:00.000Z"),
			),
		).toEqual({ applied: true });
		expect(paymentRepository.rows.map((row) => row.stripeInvoiceId)).toEqual([
			"in_evt_later",
			"in_evt_old",
		]);
		expect((await contractRepository.findByTenantId("tenant-a"))?.status).toBe(
			"active",
		);
		expect(await eventRepository.hasProcessed("evt_old")).toBe(true);
	});

	it("records the newest event time on the contract after applying an event", async () => {
		const { contractRepository, deps } = setup([
			contractOf("active", {
				lastStripeEventAtIso: "2026-01-10T00:00:00.000Z",
			}),
		]);
		await TenantStripeEventApply(
			deps,
			invoicePaymentFailed("evt_new", "2026-01-12T00:00:00.000Z"),
		);
		const contract = await contractRepository.findByTenantId("tenant-a");
		expect(contract?.status).toBe("paymentFailed");
		expect(contract?.lastStripeEventAtIso).toBe("2026-01-12T00:00:00.000Z");
	});

	it("affects only the tenant named in the event's metadata", async () => {
		const { contractRepository, paymentRepository, deps } = setup([
			contractOf("active"),
			contractOf("active", {
				tenantId: "tenant-b",
				stripeCustomerId: "cus_b",
				stripeSubscriptionId: "sub_b",
			}),
		]);
		await TenantStripeEventApply(deps, {
			...invoicePaymentFailed("evt_b", "2026-01-02T00:00:00.000Z"),
			tenantId: "tenant-b",
			subscriptionId: "sub_b",
		});
		expect((await contractRepository.findByTenantId("tenant-a"))?.status).toBe(
			"active",
		);
		expect((await contractRepository.findByTenantId("tenant-b"))?.status).toBe(
			"paymentFailed",
		);
		expect(paymentRepository.rows.map((row) => row.tenantId)).toEqual([
			"tenant-b",
		]);
	});

	it("answers a checkout completion for a tenant with no contract with a retry and does not mark it processed", async () => {
		const { contractRepository, eventRepository, deps } = setup([
			contractOf("active"),
		]);
		expect(
			await TenantStripeEventApply(deps, {
				...checkoutCompleted("evt_x", "2026-01-02T00:00:00.000Z"),
				tenantId: "tenant-missing",
			}),
		).toEqual({ applied: false, reason: "contractNotReady" });
		expect((await contractRepository.findByTenantId("tenant-a"))?.status).toBe(
			"active",
		);
		expect(await eventRepository.hasProcessed("evt_x")).toBe(false);
	});

	it("marks an unhandled event type as processed without changing any contract", async () => {
		const { contractRepository, eventRepository, deps } = setup([
			contractOf("active"),
		]);
		expect(
			await TenantStripeEventApply(deps, {
				id: "evt_other",
				createdAtIso: "2026-01-02T00:00:00.000Z",
				type: "unhandled",
			}),
		).toEqual({ applied: false, reason: "unhandledEventType" });
		expect((await contractRepository.findByTenantId("tenant-a"))?.status).toBe(
			"active",
		);
		expect(await eventRepository.hasProcessed("evt_other")).toBe(true);
	});
});

describe("TenantStripeEventApply concurrent saves", () => {
	it("does not let a second save made from the same read overwrite the first", async () => {
		const contracts = new InMemoryTenantContractRepository([
			contractOf("active", {
				lastStripeEventAtIso: "2026-01-05T00:00:00.000Z",
			}),
		]);
		const read = await contracts.findByTenantId("tenant-a");
		if (read === null) throw new Error("contract missing");
		expect(
			await contracts.saveIfLastStripeEventIs(
				{ ...read, status: "paymentFailed" },
				read.lastStripeEventAtIso,
			),
		).toBe(true);
		expect(
			await contracts.saveIfLastStripeEventIs(
				{ ...read, cancelRequestedAtIso: "2026-01-06T00:00:00.000Z" },
				read.lastStripeEventAtIso,
			),
		).toBe(false);
		expect((await contracts.findByTenantId("tenant-a"))?.status).toBe(
			"paymentFailed",
		);
	});
});
