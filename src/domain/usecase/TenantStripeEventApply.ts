import type { TenantAuditAction } from "../entity/TenantAuditLog";
import type { TenantContract } from "../entity/TenantContract";
import {
	STRIPE_PRODUCT_KEY,
	type TenantStripeEvent,
} from "../entity/TenantStripeEvent";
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
		(before.status === "cancelScheduled" && after.status === "active") ||
		(before.cancelRequestedAtIso !== null &&
			after.cancelRequestedAtIso === null)
	)
		actions.push("contractWithdraw");
	if (before.status !== "ended" && after.status === "ended")
		actions.push("contractEnd");
	return actions;
};

const transition = (
	contract: TenantContract,
	event: TenantStripeEvent,
): TenantContract => {
	switch (event.type) {
		case "checkout.session.completed": {
			const reopened = contract.status === "ended";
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
			};
		}
		case "invoice.paid":
			if (contract.status === "ended") return contract;
			return {
				...contract,
				status: statusAfterPaidInvoice(contract),
				currentPeriodStartIso: event.periodStartIso,
				currentPeriodEndIso: event.periodEndIso,
			};
		case "invoice.payment_failed":
			return contract.status === "active" ||
				contract.status === "cancelScheduled" ||
				contract.status === "paymentFailed"
				? { ...contract, status: "paymentFailed" }
				: contract;
		case "customer.subscription.updated": {
			if (
				contract.status !== "active" &&
				contract.status !== "paymentFailed" &&
				contract.status !== "cancelScheduled"
			)
				return contract;
			const updated = {
				...contract,
				currentPeriodEndIso:
					event.currentPeriodEndIso ?? contract.currentPeriodEndIso,
			};
			if (event.cancelAtPeriodEnd)
				return {
					...updated,
					status:
						updated.status === "paymentFailed"
							? "paymentFailed"
							: "cancelScheduled",
					cancelRequestedAtIso:
						updated.cancelRequestedAtIso ?? event.createdAtIso,
				};
			return {
				...updated,
				status: updated.status === "paymentFailed" ? "paymentFailed" : "active",
				cancelRequestedAtIso: null,
			};
		}
		case "customer.subscription.deleted": {
			if (contract.status === "ended") return contract;
			const periodEndIso =
				event.currentPeriodEndIso ?? contract.currentPeriodEndIso;
			if (periodEndIso === null)
				throw new Error("tenantContractPeriodEndMissing");
			return {
				...contract,
				status: "ended",
				deletionScheduledAtIso: addDaysIso(
					periodEndIso,
					SUBSCRIPTION_DELETION_DAYS,
				),
			};
		}
		case "unhandled":
			return contract;
	}
};

const isStoppingStatus = (status: TenantContract["status"]) =>
	status === "paymentFailed" || status === "ended";

const recordStopInstant = (
	before: TenantContract,
	after: TenantContract,
	eventCreatedAtIso: string,
): TenantContract =>
	!isStoppingStatus(before.status) && isStoppingStatus(after.status)
		? { ...after, stoppedAtIso: eventCreatedAtIso }
		: after;

const isStalePaymentFailureStillCurrent = async (
	payments: TenantPaymentRepository,
	contract: TenantContract,
	event: TenantStripeEvent,
) => {
	if (event.type !== "invoice.payment_failed") return false;
	const rows = await payments.listByTenant(contract.tenantId);
	return !rows.some(
		(row) =>
			row.result === "succeeded" && row.occurredAtIso > event.createdAtIso,
	);
};

const statusAfterPaidInvoice = (contract: TenantContract) => {
	if (
		contract.status === "cancelScheduled" ||
		contract.cancelRequestedAtIso !== null
	)
		return "cancelScheduled";
	return "active";
};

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
			await markProcessed(contract.tenantId);
			return { applied: false, reason: "otherSubscription" };
		}
	}
	const stale =
		contract.lastStripeEventAtIso !== null &&
		event.createdAtIso < contract.lastStripeEventAtIso;
	if (
		stale &&
		!(await isStalePaymentFailureStillCurrent(deps.payments, contract, event))
	) {
		await markProcessed(contract.tenantId);
		return { applied: false, reason: "staleEvent" };
	}
	const next = recordStopInstant(
		contract,
		transition(contract, event),
		event.createdAtIso,
	);
	if (event.type === "invoice.paid")
		await deps.payments.save({
			stripeInvoiceId: event.invoiceId,
			tenantId: contract.tenantId,
			result: "succeeded",
			amountIncludingTaxYen: event.amountDueYen,
			occurredAtIso: event.createdAtIso,
		});
	if (event.type === "invoice.payment_failed")
		await deps.payments.save({
			stripeInvoiceId: event.invoiceId,
			tenantId: contract.tenantId,
			result: "failed",
			amountIncludingTaxYen: event.amountDueYen,
			occurredAtIso: event.createdAtIso,
		});
	const saved = await deps.contracts.saveIfLastStripeEventIs(
		{
			...next,
			lastStripeEventAtIso: stale
				? contract.lastStripeEventAtIso
				: event.createdAtIso,
		},
		contract.lastStripeEventAtIso,
	);
	if (!saved) {
		const latest = await deps.contracts.findByTenantId(contract.tenantId);
		if (latest?.lastStripeEventAtIso === event.createdAtIso) {
			await markProcessed(contract.tenantId);
			return { applied: false, reason: "alreadyProcessed" };
		}
		return { applied: false, reason: "concurrentUpdate" };
	}
	if (deps.recordContractChange)
		for (const action of contractAuditActions(contract, next, event))
			await deps.recordContractChange({ tenantId: contract.tenantId, action });
	await markProcessed(contract.tenantId);
	return { applied: true };
}
