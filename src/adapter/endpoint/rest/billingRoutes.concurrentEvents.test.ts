import { createHmac } from "node:crypto";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { TenantContract } from "../../../domain/entity/TenantContract";
import {
	InMemoryTenantCheckoutSessionRepository,
	InMemoryTenantContractRepository,
	InMemoryTenantPaymentRepository,
	InMemoryTenantStripeEventRepository,
} from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import { InMemoryOperatorErrorStateRepository } from "../../../domain/usecase/testDoubles";
import { createStripeWebhookRoutes } from "./billingRoutes";

const webhookSecret = "whsec_example";
const nowIso = "2026-02-10T00:00:00.000Z";
const nowSeconds = Date.parse(nowIso) / 1000;
const periodStart = nowSeconds;
const periodEnd = nowSeconds + 28 * 86_400;
const metadata = { product: "meeting-facilitator", tenant_id: "tenant-a" };

const eventTypes = [
	"checkout.session.completed",
	"invoice.paid",
	"invoice.payment_failed",
	"customer.subscription.updated",
	"customer.subscription.deleted",
] as const;
type EventType = (typeof eventTypes)[number];

const objectOf = (type: EventType) => {
	const invoice = {
		customer: "cus_new",
		amount_due: 33000,
		parent: {
			type: "subscription_details",
			subscription_details: { subscription: "sub_new", metadata },
		},
		lines: { data: [{ period: { start: periodStart, end: periodEnd } }] },
	};
	const subscription = {
		id: "sub_new",
		customer: "cus_new",
		metadata,
		items: { data: [{ current_period_end: periodEnd }] },
	};
	switch (type) {
		case "checkout.session.completed":
			return {
				id: "cs_new",
				customer: "cus_new",
				subscription: "sub_new",
				metadata,
			};
		case "invoice.paid":
			return { ...invoice, id: "in_paid" };
		case "invoice.payment_failed":
			return { ...invoice, id: "in_failed" };
		case "customer.subscription.updated":
			return { ...subscription, cancel_at_period_end: true };
		case "customer.subscription.deleted":
			return subscription;
	}
};

const eventOf = (type: EventType) =>
	JSON.stringify({
		id: `evt_${type}`,
		type,
		created: nowSeconds,
		data: { object: objectOf(type) },
	});

const awaitingPayment: TenantContract = {
	tenantId: "tenant-a",
	planId: "standard",
	status: "awaitingPayment",
	currentPeriodStartIso: null,
	currentPeriodEndIso: null,
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	stripeCustomerId: null,
	stripeSubscriptionId: null,
	lastStripeEventAtIso: null,
};

const active: TenantContract = {
	...awaitingPayment,
	status: "active",
	currentPeriodStartIso: "2026-01-10T00:00:00.000Z",
	currentPeriodEndIso: nowIso,
	stripeCustomerId: "cus_new",
	stripeSubscriptionId: "sub_new",
	lastStripeEventAtIso: "2026-01-10T00:00:00.000Z",
};

const ended: TenantContract = {
	...active,
	status: "ended",
	stripeCustomerId: "cus_old",
	stripeSubscriptionId: "sub_old",
	currentPeriodEndIso: "2026-02-01T00:00:00.000Z",
	cancelRequestedAtIso: "2026-01-20T00:00:00.000Z",
	cancelRequestTimesIso: ["2026-01-20T00:00:00.000Z"],
	deletionScheduledAtIso: "2026-05-02T00:00:00.000Z",
	stoppedAtIso: "2026-02-01T00:00:00.000Z",
	lastStripeEventAtIso: "2026-02-01T00:00:00.000Z",
	lastPeriodEventAtIso: "2026-02-01T00:00:00.000Z",
};

class SimultaneousReadContractRepository extends InMemoryTenantContractRepository {
	private waiting: (() => void)[] = [];
	constructor(
		contracts: TenantContract[],
		private remainingReads: number,
	) {
		super(contracts);
	}
	async findByTenantId(tenantId: string) {
		const contract = await super.findByTenantId(tenantId);
		if (this.remainingReads === 0) return contract;
		this.remainingReads--;
		if (this.remainingReads === 0) for (const resume of this.waiting) resume();
		else await new Promise<void>((resolve) => this.waiting.push(resolve));
		return contract;
	}
}

const setup = async (contract: TenantContract, simultaneousReads: number) => {
	const contracts = new SimultaneousReadContractRepository(
		[contract],
		simultaneousReads,
	);
	const checkouts = new InMemoryTenantCheckoutSessionRepository();
	const payments = new InMemoryTenantPaymentRepository();
	const audits: string[] = [];
	const cancelled: string[] = [];
	if (contract.status !== "active") {
		await checkouts.reserve({
			tenantId: "tenant-a",
			expected: null,
			next: { planId: "standard", attemptId: "attempt", startedAtIso: nowIso },
		});
		await checkouts.attachStripeSession({
			tenantId: "tenant-a",
			attemptId: "attempt",
			stripeSessionId: "cs_new",
		});
	}
	const unexpected = async () => {
		throw new Error("unexpectedStripeCall");
	};
	const app = new Hono();
	app.route(
		"/",
		createStripeWebhookRoutes({
			webhookSecret,
			contracts,
			checkouts,
			payments,
			stripeEvents: new InMemoryTenantStripeEventRepository(),
			clock: { nowIso: () => nowIso },
			waitMilliseconds: () => new Promise((resolve) => setTimeout(resolve, 1)),
			stripe: {
				createCheckoutSession: unexpected,
				retrieveCheckoutSession: unexpected,
				setSubscriptionCancelAtPeriodEnd: unexpected,
				createPortalSession: unexpected,
				cancelSubscription: async ({ subscriptionId }) => {
					cancelled.push(subscriptionId);
				},
			},
			operatorErrors: {
				states: new InMemoryOperatorErrorStateRepository(),
				mailSender: { send: async () => undefined },
				operatorEmail: "operator@example.com",
			},
			tenantAudit: async ({ action }) => {
				audits.push(action);
			},
		}),
	);
	const deliver = async (body: string) => {
		const signature = createHmac("sha256", webhookSecret)
			.update(`${nowSeconds}.${body}`)
			.digest("hex");
		const response = await app.request("/stripe/webhook", {
			method: "POST",
			headers: { "stripe-signature": `t=${nowSeconds},v1=${signature}` },
			body,
		});
		return response.status;
	};
	const outcome = async () => {
		const { revision: _revision, ...stored } = (await contracts.findByTenantId(
			"tenant-a",
		)) as TenantContract;
		return {
			contract: stored,
			payments: payments.rows.map((row) => row.stripeInvoiceId).sort(),
			audits: [...audits].sort(),
			checkout: await checkouts.findByTenantId("tenant-a"),
			cancelled,
		};
	};
	return { deliver, outcome };
};

const pairs = eventTypes.flatMap((first, index) =>
	eventTypes.slice(index + 1).map((second) => ({ first, second })),
);

describe("two Stripe events arriving together", () => {
	it.each(pairs)(
		"applies both $first and $second on one delivery",
		async ({ first, second }) => {
			const start =
				first === "checkout.session.completed" ? awaitingPayment : active;
			const together = await setup(start, 2);
			expect(
				await Promise.all([
					together.deliver(eventOf(first)),
					together.deliver(eventOf(second)),
				]),
			).toEqual([200, 200]);
			const outcome = await together.outcome();

			const sequential = [];
			for (const order of [
				[first, second],
				[second, first],
			]) {
				const one = await setup(start, 0);
				const statuses = [];
				for (const type of order)
					statuses.push(await one.deliver(eventOf(type)));
				if (statuses.every((status) => status === 200))
					sequential.push(await one.outcome());
			}
			expect(sequential.length).toBeGreaterThan(0);
			expect(sequential).toContainEqual(outcome);
			expect(outcome.cancelled).toEqual([]);
			expect(outcome.checkout).toBeNull();
			expect(outcome.contract.stripeCustomerId).toBe("cus_new");
			expect(outcome.payments).toEqual(
				[first, second]
					.filter((type) => type.startsWith("invoice."))
					.map((type) => (type === "invoice.paid" ? "in_paid" : "in_failed"))
					.sort(),
			);
			expect(new Set(outcome.audits).size).toBe(outcome.audits.length);
		},
	);

	it.each(["awaitingPayment", "ended"] as const)(
		"completes a contract that is %s whether invoice.paid comes before, after or with the checkout",
		async (status) => {
			const start = status === "ended" ? ended : awaitingPayment;
			const invoice = eventOf("invoice.paid");
			const checkout = eventOf("checkout.session.completed");
			const outcomes = [];
			for (const order of [
				[invoice, checkout],
				[checkout, invoice],
			]) {
				const one = await setup(start, 0);
				for (const event of order) expect(await one.deliver(event)).toBe(200);
				for (const event of order) expect(await one.deliver(event)).toBe(200);
				outcomes.push(await one.outcome());
			}
			const together = await setup(start, 2);
			expect(
				await Promise.all([
					together.deliver(invoice),
					together.deliver(checkout),
				]),
			).toEqual([200, 200]);
			outcomes.push(await together.outcome());
			expect(
				new Set(
					outcomes.map((outcome) =>
						JSON.stringify(outcome.contract.cancelRequestTimesIso ?? []),
					),
				).size,
			).toBe(1);
			for (const outcome of outcomes) {
				expect(outcome).toMatchObject({
					contract: {
						status: "active",
						stripeCustomerId: "cus_new",
						stripeSubscriptionId: "sub_new",
						currentPeriodStartIso: new Date(periodStart * 1000).toISOString(),
						currentPeriodEndIso: new Date(periodEnd * 1000).toISOString(),
						cancelRequestedAtIso: null,
						deletionScheduledAtIso: null,
					},
					payments: ["in_paid"],
					audits: ["contractStart"],
					checkout: null,
					cancelled: [],
				});
			}
		},
	);

	it("records one payment failure when the same event arrives twice together", async () => {
		const { deliver, outcome } = await setup(active, 2);
		const failure = eventOf("invoice.payment_failed");
		expect(await Promise.all([deliver(failure), deliver(failure)])).toEqual([
			200, 200,
		]);
		expect(await outcome()).toMatchObject({
			contract: { status: "paymentFailed" },
			payments: ["in_failed"],
			audits: ["contractPaymentFailed"],
		});
	});
});
