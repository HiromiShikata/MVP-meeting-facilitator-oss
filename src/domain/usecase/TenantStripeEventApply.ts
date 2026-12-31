import type { TenantAuditAction } from "../entity/TenantAuditLog";
import type { TenantContract } from "../entity/TenantContract";
import {
	STRIPE_PRODUCT_KEY,
	type TenantStripeEvent,
} from "../entity/TenantStripeEvent";
import type { TenantPayment } from "../entity/TenantPayment";
import type { TenantCheckoutSessionRepository } from "./adapter-interface/repository/TenantCheckoutSessionRepository";
import type { TenantContractRepository } from "./adapter-interface/repository/TenantContractRepository";
import type { TenantPaymentRepository } from "./adapter-interface/repository/TenantPaymentRepository";
import type { TenantStripeEventRepository } from "./adapter-interface/repository/TenantStripeEventRepository";
import { acceptsNewCheckout } from "./TenantCheckoutAccepts";

export type TenantStripeEventApplyResult =
	| { applied: true }
	| {
			applied: false;
			reason:
				| "alreadyProcessed"
				| "notOurs"
				| "unhandledEventType"
				| "otherSubscription"
				| "staleEvent"
				| "contractNotReady"
				| "concurrentUpdate";
	  }
	| {
			applied: false;
			reason: "subscriptionNotAccepted";
			subscriptionId: string;
	  };

const SUBSCRIPTION_DELETION_DAYS = 90;
const DAY_MS = 86_400_000;

const addDaysIso = (iso: string, days: number) =>
	new Date(Date.parse(iso) + days * DAY_MS).toISOString();

const contractAuditActions = (
	before: TenantContract,
	after: TenantContract,
	event: TenantStripeEvent,
): TenantAuditAction[] => {
	const actions: TenantAuditAction[] = [];
	if (event.type === "invoice.payment_failed")
		actions.push("contractPaymentFailed");
	if (
		(before.status === "awaitingPayment" || before.status === "ended") &&
		after.status === "active"
	)
		actions.push("contractStart");
	if (
		(before.status !== "cancelScheduled" &&
			after.status === "cancelScheduled") ||
		(before.cancelRequestedAtIso === null &&
			after.cancelRequestedAtIso !== null)
	)
		actions.push("contractCancel");
	if (
		after.status !== "ended" &&
		((before.status === "cancelScheduled" && after.status === "active") ||
			(before.cancelRequestedAtIso !== null &&
				after.cancelRequestedAtIso === null))
	)
		actions.push("contractWithdraw");
	if (before.status !== "ended" && after.status === "ended")
		actions.push("contractEnd");
	return actions;
};

type EventOf<Type extends TenantStripeEvent["type"]> = Extract<
	TenantStripeEvent,
	{ type: Type }
>;

const isOlderThan = (
	createdAtIso: string,
	watermarkIso: string | null | undefined,
) =>
	watermarkIso !== null &&
	watermarkIso !== undefined &&
	createdAtIso < watermarkIso;

const laterIso = (createdAtIso: string, currentIso: string | null) =>
	currentIso !== null && currentIso > createdAtIso ? currentIso : createdAtIso;

const isLaterPayment = (payment: TenantPayment, other: TenantPayment) => {
	if (payment.occurredAtIso !== other.occurredAtIso)
		return payment.occurredAtIso > other.occurredAtIso;
	if (payment.stripeInvoiceId !== other.stripeInvoiceId)
		return payment.stripeInvoiceId > other.stripeInvoiceId;
	return payment.result === "succeeded";
};

const latestPayment = (payments: TenantPayment[]) =>
	payments.reduce<TenantPayment | null>(
		(latest, payment) =>
			latest === null || isLaterPayment(payment, latest) ? payment : latest,
		null,
	);

const statusWhileRunning = (
	paymentFailed: boolean,
	cancelRequested: boolean,
): TenantContract["status"] => {
	if (paymentFailed) return "paymentFailed";
	return cancelRequested ? "cancelScheduled" : "active";
};

const stopInstantAtEnd = (
	contract: TenantContract,
	payments: TenantPayment[],
	endedAtIso: string,
) => {
	const latest = latestPayment(
		payments.filter((payment) => payment.occurredAtIso <= endedAtIso),
	);
	if (latest !== null)
		return latest.result === "failed" ? latest.occurredAtIso : endedAtIso;
	const stoppedAtIso = contract.stoppedAtIso ?? null;
	return contract.status === "paymentFailed" &&
		stoppedAtIso !== null &&
		stoppedAtIso < endedAtIso
		? stoppedAtIso
		: endedAtIso;
};

const applyCheckout = (
	contract: TenantContract,
	event: EventOf<"checkout.session.completed">,
): TenantContract => {
	const reopened = contract.status === "ended";
	if (
		isOlderThan(event.createdAtIso, contract.lastSubscriptionEventAtIso) ||
		(reopened && isOlderThan(event.createdAtIso, contract.lastPeriodEventAtIso))
	)
		return contract;
	return {
		...contract,
		status: "active",
		stripeCustomerId: event.customerId,
		stripeSubscriptionId: event.subscriptionId,
		currentPeriodStartIso: reopened
			? event.createdAtIso
			: (contract.currentPeriodStartIso ?? event.createdAtIso),
		currentPeriodEndIso: reopened ? null : contract.currentPeriodEndIso,
		cancelRequestedAtIso: null,
		deletionScheduledAtIso: null,
		lastSubscriptionEventAtIso: event.createdAtIso,
	};
};

const applyInvoice = (
	contract: TenantContract,
	event: EventOf<"invoice.paid" | "invoice.payment_failed">,
	payments: TenantPayment[],
): TenantContract => {
	if (contract.status === "ended") {
		const endedAtIso = contract.lastPeriodEventAtIso ?? null;
		return endedAtIso === null || event.createdAtIso > endedAtIso
			? contract
			: {
					...contract,
					stoppedAtIso: stopInstantAtEnd(contract, payments, endedAtIso),
				};
	}
	if (
		contract.status === "awaitingPayment" &&
		event.type === "invoice.payment_failed"
	)
		return contract;
	const latestFailure = latestPayment(
		payments.filter((payment) => payment.result === "failed"),
	);
	const next: TenantContract = {
		...contract,
		status: statusWhileRunning(
			latestPayment(payments)?.result === "failed",
			contract.status === "cancelScheduled" ||
				contract.cancelRequestedAtIso !== null,
		),
		...(latestFailure === null
			? {}
			: { stoppedAtIso: latestFailure.occurredAtIso }),
	};
	if (
		event.type !== "invoice.paid" ||
		isOlderThan(event.createdAtIso, contract.lastPeriodEventAtIso)
	)
		return next;
	return {
		...next,
		currentPeriodStartIso: event.periodStartIso,
		currentPeriodEndIso: event.periodEndIso,
		lastPeriodEventAtIso: event.createdAtIso,
	};
};

const earlierIso = (a: string, b: string | null) =>
	b === null || a < b ? a : b;

const laterOrNull = (a: string | null, b: string) =>
	a === null || b > a ? b : a;

// Keeps the earliest request of the current cancellation, whatever the delivery order.
// A resume ends every request made before it; a request made after the latest resume
// starts or keeps the current cancellation. The latest such request is kept so that a
// resume arriving after the later request can start a new cancellation from it.
const applyCancelRequest = (
	contract: TenantContract,
	event: EventOf<"customer.subscription.updated">,
): TenantContract => {
	const at = event.createdAtIso;
	const resumedAt = contract.cancelResumedAtIso ?? null;
	const lastRequestedAt = contract.cancelLastRequestedAtIso ?? null;
	const watermark = laterIso(at, contract.lastSubscriptionEventAtIso ?? null);
	if (resumedAt !== null && at <= resumedAt)
		return { ...contract, lastSubscriptionEventAtIso: watermark };
	if (event.cancelAtPeriodEnd)
		return {
			...contract,
			lastSubscriptionEventAtIso: watermark,
			cancelRequestedAtIso:
				contract.cancelRequestedAtIso === null ||
				contract.cancelRequestedAtIso === undefined
					? at
					: earlierIso(at, contract.cancelRequestedAtIso),
			cancelLastRequestedAtIso: laterOrNull(lastRequestedAt, at),
		};
	const requested = contract.cancelRequestedAtIso ?? null;
	const keptRequest =
		requested === null
			? null
			: requested > at
				? requested
				: lastRequestedAt !== null && lastRequestedAt > at
					? lastRequestedAt
					: null;
	return {
		...contract,
		lastSubscriptionEventAtIso: watermark,
		cancelResumedAtIso: at,
		cancelRequestedAtIso: keptRequest,
		cancelLastRequestedAtIso: keptRequest === null ? null : lastRequestedAt,
	};
};

const applySubscriptionUpdate = (
	contract: TenantContract,
	event: EventOf<"customer.subscription.updated">,
): TenantContract => {
	if (contract.status === "awaitingPayment") return contract;
	const outdated = isOlderThan(
		event.createdAtIso,
		contract.lastSubscriptionEventAtIso,
	);
	if (contract.status === "ended") {
		const endedAtIso = contract.lastPeriodEventAtIso ?? null;
		return outdated || endedAtIso === null || event.createdAtIso > endedAtIso
			? contract
			: applyCancelRequest(contract, event);
	}
	const cancelled = applyCancelRequest(contract, event);
	const next: TenantContract = outdated
		? cancelled
		: {
				...cancelled,
				status: statusWhileRunning(
					contract.status === "paymentFailed",
					cancelled.cancelRequestedAtIso !== null,
				),
			};
	if (
		event.currentPeriodEndIso === null ||
		isOlderThan(event.createdAtIso, contract.lastPeriodEventAtIso)
	)
		return next;
	return {
		...next,
		currentPeriodEndIso: event.currentPeriodEndIso,
		lastPeriodEventAtIso: event.createdAtIso,
	};
};

const applyDeletion = (
	contract: TenantContract,
	event: EventOf<"customer.subscription.deleted">,
	payments: TenantPayment[],
): TenantContract => {
	if (contract.status === "ended") return contract;
	const periodEndIso =
		event.currentPeriodEndIso ?? contract.currentPeriodEndIso;
	if (periodEndIso === null) throw new Error("tenantContractPeriodEndMissing");
	return {
		...contract,
		status: "ended",
		currentPeriodEndIso: periodEndIso,
		cancelRequestedAtIso:
			contract.cancelRequestedAtIso !== null &&
			contract.cancelRequestedAtIso > event.createdAtIso
				? null
				: contract.cancelRequestedAtIso,
		deletionScheduledAtIso: addDaysIso(
			periodEndIso,
			SUBSCRIPTION_DELETION_DAYS,
		),
		stoppedAtIso: stopInstantAtEnd(contract, payments, event.createdAtIso),
		lastPeriodEventAtIso: event.createdAtIso,
	};
};

const transition = (
	contract: TenantContract,
	event: Exclude<TenantStripeEvent, { type: "unhandled" }>,
	payments: TenantPayment[],
): TenantContract => {
	switch (event.type) {
		case "checkout.session.completed":
			return applyCheckout(contract, event);
		case "invoice.paid":
		case "invoice.payment_failed":
			return applyInvoice(contract, event, payments);
		case "customer.subscription.updated":
			return applySubscriptionUpdate(contract, event);
		case "customer.subscription.deleted":
			return applyDeletion(contract, event, payments);
	}
};

const isOutdatedSubscriptionChange = (
	contract: TenantContract,
	event: TenantStripeEvent,
) =>
	(event.type === "checkout.session.completed" &&
		(isOlderThan(event.createdAtIso, contract.lastSubscriptionEventAtIso) ||
			isOlderThan(event.createdAtIso, contract.lastPeriodEventAtIso))) ||
	(event.type === "customer.subscription.updated" &&
		isOlderThan(event.createdAtIso, contract.lastSubscriptionEventAtIso));

export async function TenantStripeEventApply(
	deps: {
		contracts: TenantContractRepository;
		checkouts: TenantCheckoutSessionRepository;
		payments: TenantPaymentRepository;
		stripeEvents: TenantStripeEventRepository;
		clock: { nowIso(): string };
		recordContractChange?: (change: {
			tenantId: string;
			action: TenantAuditAction;
		}) => Promise<void>;
	},
	event: TenantStripeEvent,
): Promise<TenantStripeEventApplyResult> {
	if (await deps.stripeEvents.hasProcessed(event.id))
		return { applied: false, reason: "alreadyProcessed" };
	const processedAtIso = deps.clock.nowIso();
	const settleCheckout = async () => {
		if (event.type === "checkout.session.completed" && event.tenantId !== null)
			await deps.checkouts.settleStripeSession({
				tenantId: event.tenantId,
				stripeSessionId: event.stripeSessionId,
			});
	};
	const markProcessed = async (tenantId: string | null) => {
		await settleCheckout();
		await deps.stripeEvents.markProcessed({
			eventId: event.id,
			tenantId,
			processedAtIso,
		});
	};
	const savePaymentRow = async (tenantId: string) => {
		if (
			event.type !== "invoice.paid" &&
			event.type !== "invoice.payment_failed"
		)
			return;
		await deps.payments.save({
			stripeInvoiceId: event.invoiceId,
			tenantId,
			stripeSubscriptionId: event.subscriptionId,
			result: event.type === "invoice.paid" ? "succeeded" : "failed",
			amountIncludingTaxYen: event.amountDueYen,
			occurredAtIso: event.createdAtIso,
		});
	};
	if (event.type === "unhandled") {
		await markProcessed(null);
		return { applied: false, reason: "unhandledEventType" };
	}
	if (event.productKey !== STRIPE_PRODUCT_KEY)
		return { applied: false, reason: "notOurs" };
	if (event.tenantId === null) throw new Error("stripeEventTenantMissing");
	const contract = await deps.contracts.findByTenantId(event.tenantId);
	if (!contract) return { applied: false, reason: "contractNotReady" };
	if (event.type === "checkout.session.completed") {
		if (contract.stripeSubscriptionId === event.subscriptionId) {
			await markProcessed(contract.tenantId);
			return { applied: false, reason: "alreadyProcessed" };
		}
		const bindable =
			acceptsNewCheckout(contract, deps.clock.nowIso()) &&
			(contract.status === "ended" || contract.stripeSubscriptionId === null);
		if (!bindable) {
			await settleCheckout();
			return {
				applied: false,
				reason: "subscriptionNotAccepted",
				subscriptionId: event.subscriptionId,
			};
		}
	} else {
		if (contract.stripeSubscriptionId === null)
			return { applied: false, reason: "contractNotReady" };
		if (contract.stripeSubscriptionId !== event.subscriptionId) {
			if (
				contract.status === "ended" &&
				(event.type === "invoice.paid" ||
					event.type === "invoice.payment_failed")
			)
				return { applied: false, reason: "contractNotReady" };
			await savePaymentRow(contract.tenantId);
			await markProcessed(contract.tenantId);
			return { applied: false, reason: "otherSubscription" };
		}
	}
	await savePaymentRow(contract.tenantId);
	const next = transition(
		contract,
		event,
		(await deps.payments.listByTenant(contract.tenantId)).filter(
			(payment) =>
				payment.stripeSubscriptionId === contract.stripeSubscriptionId,
		),
	);
	if (next === contract && isOutdatedSubscriptionChange(contract, event)) {
		await markProcessed(contract.tenantId);
		return { applied: false, reason: "staleEvent" };
	}
	const saved = await deps.contracts.saveIfLastStripeEventIs(
		{
			...next,
			lastStripeEventAtIso: laterIso(
				event.createdAtIso,
				contract.lastStripeEventAtIso,
			),
		},
		contract.lastStripeEventAtIso,
	);
	if (!saved) return { applied: false, reason: "concurrentUpdate" };
	if (deps.recordContractChange)
		for (const action of contractAuditActions(contract, next, event))
			await deps.recordContractChange({ tenantId: contract.tenantId, action });
	await markProcessed(contract.tenantId);
	return { applied: true };
}
