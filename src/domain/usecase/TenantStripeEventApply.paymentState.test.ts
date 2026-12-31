import { describe, expect, it, vi } from "vitest";
import type { Plan } from "../entity/Plan";
import type { TenantContract } from "../entity/TenantContract";
import {
	STRIPE_PRODUCT_KEY,
	type TenantStripeEvent,
} from "../entity/TenantStripeEvent";
import type { TenantUsage } from "../entity/TenantUsage";
import { MeetingBotDueLaunch } from "./MeetingBotDueLaunch";
import { MeetingBotLaunchAdmit } from "./MeetingBotLaunchAdmit";
import { TenantAccessResolve } from "./TenantAccessResolve";
import { TenantMeetingAdmissionJudge } from "./TenantMeetingAdmissionJudge";
import { TenantStripeEventApply } from "./TenantStripeEventApply";
import {
	InMemoryTenantCheckoutSessionRepository,
	InMemoryTenantContractRepository,
	InMemoryTenantMeetingMinuteReservationRepository,
	InMemoryTenantPaymentRepository,
	InMemoryTenantStripeEventRepository,
	InMemoryTenantUsageRepository,
} from "./testing/tenantContractInMemoryRepositories";

const periodStartIso = "2026-01-01T00:00:00.000Z";
const periodEndIso = "2026-02-01T00:00:00.000Z";
const eventTimeIso = "2026-01-20T00:00:00.000Z";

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

const paymentFailed = (id = "evt_failed"): TenantStripeEvent => ({
	id,
	createdAtIso: eventTimeIso,
	type: "invoice.payment_failed",
	productKey: STRIPE_PRODUCT_KEY,
	tenantId: "tenant-a",
	subscriptionId: "sub_a",
	invoiceId: `in_${id}`,
	amountDueYen: 1100,
});

const subscriptionUpdated = (
	cancelAtPeriodEnd: boolean,
	id = `evt_cancel_${cancelAtPeriodEnd}`,
): TenantStripeEvent => ({
	id,
	createdAtIso: eventTimeIso,
	type: "customer.subscription.updated",
	productKey: STRIPE_PRODUCT_KEY,
	tenantId: "tenant-a",
	subscriptionId: "sub_a",
	cancelAtPeriodEnd,
	currentPeriodEndIso: periodEndIso,
});

const invoicePaid = (): TenantStripeEvent => ({
	id: "evt_paid",
	createdAtIso: "2026-01-21T00:00:00.000Z",
	type: "invoice.paid",
	productKey: STRIPE_PRODUCT_KEY,
	tenantId: "tenant-a",
	subscriptionId: "sub_a",
	invoiceId: "in_paid",
	amountDueYen: 1100,
	periodStartIso: periodEndIso,
	periodEndIso: "2026-03-01T00:00:00.000Z",
});

const subscriptionDeleted = (): TenantStripeEvent => ({
	id: "evt_deleted",
	createdAtIso: "2026-02-01T00:00:00.000Z",
	type: "customer.subscription.deleted",
	productKey: STRIPE_PRODUCT_KEY,
	tenantId: "tenant-a",
	subscriptionId: "sub_a",
	currentPeriodEndIso: periodEndIso,
});

const setup = () => {
	const contracts = new InMemoryTenantContractRepository([activeContract()]);
	const deps = {
		contracts,
		checkouts: new InMemoryTenantCheckoutSessionRepository(),
		payments: new InMemoryTenantPaymentRepository(),
		stripeEvents: new InMemoryTenantStripeEventRepository(),
		clock: { nowIso: () => eventTimeIso },
	};
	return { contracts, deps };
};

const apply = async (events: TenantStripeEvent[]) => {
	const state = setup();
	for (const event of events) await TenantStripeEventApply(state.deps, event);
	return {
		...state,
		contract: await state.contracts.findByTenantId("tenant-a"),
	};
};

const plan: Plan = {
	id: "standard",
	monthlyAmountExcludingTaxYen: 30000,
	monthlyAmountIncludingTaxYen: 1100,
	includedMeetingMinutes: 60,
	billingPeriod: "monthly",
	stripePriceId: "price_standard",
};

const meeting = {
	id: "meeting-a",
	tenantId: "tenant-a",
	startsAt: "2026-01-20T00:00:00.000Z",
	endsAt: "2026-01-20T01:00:00.000Z",
};

describe("payment state acceptance", () => {
	it.each([
		{
			name: "awaitingPayment with cancelAtPeriodEnd false",
			status: "awaitingPayment" as const,
			cancelAtPeriodEnd: false,
		},
		{
			name: "awaitingPayment with cancelAtPeriodEnd true",
			status: "awaitingPayment" as const,
			cancelAtPeriodEnd: true,
		},
		{
			name: "ended with cancelAtPeriodEnd false",
			status: "ended" as const,
			cancelAtPeriodEnd: false,
		},
		{
			name: "ended with cancelAtPeriodEnd true",
			status: "ended" as const,
			cancelAtPeriodEnd: true,
		},
	])(
		"subscription updates must not grant use to a contract that has not been paid or that has ended: $name",
		async ({ status, cancelAtPeriodEnd }) => {
			const startingContract = { ...activeContract(), status };
			const contracts = new InMemoryTenantContractRepository([
				startingContract,
			]);
			const deps = {
				contracts,
				checkouts: new InMemoryTenantCheckoutSessionRepository(),
				payments: new InMemoryTenantPaymentRepository(),
				stripeEvents: new InMemoryTenantStripeEventRepository(),
				clock: { nowIso: () => eventTimeIso },
			};
			const startingAccess = TenantAccessResolve({
				contract: startingContract,
				nowIso: eventTimeIso,
			});

			await TenantStripeEventApply(
				deps,
				subscriptionUpdated(cancelAtPeriodEnd),
			);
			const savedContract = await contracts.findByTenantId("tenant-a");
			expect(savedContract?.status).toBe(status);
			expect(
				TenantAccessResolve({
					contract: savedContract,
					nowIso: eventTimeIso,
				}),
			).toEqual(startingAccess);
		},
	);

	it.each([
		{
			name: "payment failure followed by cancellation request",
			events: [paymentFailed(), subscriptionUpdated(true)],
			cancelRequestedAtIso: eventTimeIso,
		},
		{
			name: "cancellation request followed by payment failure",
			events: [subscriptionUpdated(true), paymentFailed()],
			cancelRequestedAtIso: eventTimeIso,
		},
		{
			name: "payment failure, cancellation withdrawal",
			events: [
				paymentFailed(),
				subscriptionUpdated(true),
				subscriptionUpdated(false),
			],
			cancelRequestedAtIso: null,
		},
	])(
		"$name leaves meetings and bots stopped while billing and export remain usable",
		async ({ events, cancelRequestedAtIso }) => {
			const { contract } = await apply(events);
			expect(contract?.cancelRequestedAtIso).toBe(cancelRequestedAtIso);
			expect(TenantAccessResolve({ contract, nowIso: eventTimeIso })).toEqual({
				meetingsAndBots: false,
				billingAndExport: true,
			});
		},
	);

	it("produces the same stopped state for either Stripe delivery order and ignores a repeated event", async () => {
		const first = await apply([paymentFailed(), subscriptionUpdated(true)]);
		const second = await apply([subscriptionUpdated(true), paymentFailed()]);
		const repeated = await apply([
			paymentFailed(),
			subscriptionUpdated(true),
			subscriptionUpdated(true, "evt_cancel_repeat"),
		]);
		expect(first.contract).toMatchObject({
			cancelRequestedAtIso: eventTimeIso,
			currentPeriodEndIso: periodEndIso,
		});
		expect(second.contract).toEqual(first.contract);
		expect({ ...repeated.contract, revision: undefined }).toEqual({
			...first.contract,
			revision: undefined,
		});
	});

	it.each([
		{
			name: "a failed payment",
			events: [paymentFailed()],
			cancelRequestedAtIso: null,
		},
		{
			name: "a failed renewal during pending cancellation",
			events: [subscriptionUpdated(true), paymentFailed()],
			cancelRequestedAtIso: eventTimeIso,
		},
	])(
		"$name is restored by a successful payment without clearing pending cancellation",
		async ({ events, cancelRequestedAtIso }) => {
			const { contracts, deps } = await apply(events);
			await TenantStripeEventApply(deps, invoicePaid());
			const contract = await contracts.findByTenantId("tenant-a");
			expect(contract?.status).toBe(
				cancelRequestedAtIso === null ? "active" : "cancelScheduled",
			);
			expect(contract?.cancelRequestedAtIso).toBe(cancelRequestedAtIso);
			expect(TenantAccessResolve({ contract, nowIso: eventTimeIso })).toEqual({
				meetingsAndBots: true,
				billingAndExport: true,
			});
		},
	);

	it("records the period end of a paid contract", async () => {
		const { contract } = await apply([invoicePaid()]);
		expect(contract?.currentPeriodEndIso).toBe("2026-03-01T00:00:00.000Z");
	});

	it("keeps cancellation-requested access until a renewal payment fails", async () => {
		const { contracts, deps } = await apply([subscriptionUpdated(true)]);
		expect(
			TenantAccessResolve({
				contract: await contracts.findByTenantId("tenant-a"),
				nowIso: eventTimeIso,
			}),
		).toEqual({ meetingsAndBots: true, billingAndExport: true });

		await TenantStripeEventApply(deps, paymentFailed());
		expect(
			TenantAccessResolve({
				contract: await contracts.findByTenantId("tenant-a"),
				nowIso: eventTimeIso,
			}),
		).toEqual({ meetingsAndBots: false, billingAndExport: true });
	});

	it("ends access on deletion and schedules deletion 90 days after the period end", async () => {
		const { contract } = await apply([subscriptionDeleted()]);
		expect(contract?.status).toBe("ended");
		expect(contract?.deletionScheduledAtIso).toBe("2026-05-02T00:00:00.000Z");
		expect(TenantAccessResolve({ contract, nowIso: eventTimeIso })).toEqual({
			meetingsAndBots: false,
			billingAndExport: true,
		});
	});

	it("uses the stopped result for meeting admission, direct bot launch and every-minute bot launch", async () => {
		const { contract } = await apply([
			paymentFailed(),
			subscriptionUpdated(true),
		]);
		const usages = new InMemoryTenantUsageRepository();
		const reservations = new InMemoryTenantMeetingMinuteReservationRepository(
			usages,
		);
		expect(
			TenantMeetingAdmissionJudge({
				contract,
				plan,
				usages: [] as TenantUsage[],
				nowIso: eventTimeIso,
			}),
		).toEqual({ admitted: false, reason: "accessStopped" });
		expect(
			await MeetingBotLaunchAdmit(
				{
					contracts: { findByTenantId: async () => contract },
					plans: [plan],
					usages,
					meetingMinuteReservations: reservations,
				},
				{ meeting, nowIso: eventTimeIso },
			),
		).toEqual({ admitted: false, reason: "accessStopped" });
		const start = vi.fn(async () => undefined);
		const starter = new MeetingBotDueLaunch({
			meetings: { listScheduledForBot: async () => [meeting] },
			tenants: { list: async () => [{ id: "tenant-a", status: "active" }] },
			contracts: { findByTenantId: async () => contract },
			plans: [plan],
			usages,
			meetingMinuteReservations: reservations,
			bots: { start },
			failures: { run: async () => undefined },
		});
		await starter.run(new Date(eventTimeIso));
		expect(start).not.toHaveBeenCalled();
	});

	it("keeps the meaning of a stored active row used before the payment-state change", () => {
		const storedBeforeChange: TenantContract = {
			...activeContract(),
			lastStripeEventAtIso: null,
		};
		expect(
			TenantAccessResolve({
				contract: storedBeforeChange,
				nowIso: eventTimeIso,
			}),
		).toEqual({ meetingsAndBots: true, billingAndExport: true });
	});
});
