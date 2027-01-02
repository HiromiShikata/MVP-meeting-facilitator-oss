import { Hono, type Context } from "hono";
import type { Plan } from "../../../domain/entity/Plan";
import type { TenantAuditAction } from "../../../domain/entity/TenantAuditLog";
import type { TenantContract } from "../../../domain/entity/TenantContract";
import {
	STRIPE_PRODUCT_KEY,
	type TenantStripeEvent,
} from "../../../domain/entity/TenantStripeEvent";
import type { StripeGateway } from "../../../domain/usecase/adapter-interface/gateway/StripeGateway";
import type { TenantCheckoutSessionRepository } from "../../../domain/usecase/adapter-interface/repository/TenantCheckoutSessionRepository";
import type { TenantContractRepository } from "../../../domain/usecase/adapter-interface/repository/TenantContractRepository";
import type { TenantPaymentRepository } from "../../../domain/usecase/adapter-interface/repository/TenantPaymentRepository";
import type { TenantStripeEventRepository } from "../../../domain/usecase/adapter-interface/repository/TenantStripeEventRepository";
import type { TenantUsageRepository } from "../../../domain/usecase/adapter-interface/repository/TenantUsageRepository";
import { acceptsNewCheckout } from "../../../domain/usecase/TenantCheckoutAccepts";
import { OperatorErrorNotify } from "../../../domain/usecase/OperatorErrorNotify";
import {
	TenantStripeEventApply,
	type TenantStripeEventApplyResult,
} from "../../../domain/usecase/TenantStripeEventApply";
import { parseStripeWebhookEvent } from "./stripeWebhookEventParse";
import {
	tenantAuditEntry,
	type TenantAuditRecorder,
} from "./tenantAuditRecorder";
import { verifyStripeWebhookSignature } from "./stripeWebhookSignature";

export type BillingRouteDeps = {
	contracts: TenantContractRepository;
	checkouts: TenantCheckoutSessionRepository;
	payments: TenantPaymentRepository;
	usages: TenantUsageRepository;
	plans: Plan[];
	stripe: StripeGateway;
	clock: { nowIso(): string };
	newId(): string;
	userHasAgreedCurrentTerms(userId: string): Promise<boolean>;
	requirePermission(context: Context, key: "manageContract"): Promise<boolean>;
	appBaseUrl: string;
	isInvitedEmailAllowed?: (email: string) => boolean;
	tenantAudit?: TenantAuditRecorder;
};

export type BillingCaller = {
	tenant: { id: string; slug: string };
	user: { id: string; email: string };
};

export type BillingAuth = {
	requireAuth(context: Context): Promise<BillingCaller | null>;
};

export type StripeWebhookRouteDeps = {
	webhookSecret: string;
	contracts: TenantContractRepository;
	checkouts: TenantCheckoutSessionRepository;
	payments: TenantPaymentRepository;
	stripeEvents: TenantStripeEventRepository;
	stripe: StripeGateway;
	operatorErrors: Parameters<typeof OperatorErrorNotify>[0];
	clock: { nowIso(): string };
	waitMilliseconds(milliseconds: number): Promise<void>;
	tenantAudit?: TenantAuditRecorder;
};

type ErrorStatus = 400 | 401 | 403 | 409 | 422 | 503;

const CHECKOUT_RESERVATION_STALE_MS = 5 * 60 * 1000;

const STRIPE_EVENT_RETRY_DELAYS_MS = [50, 100, 200, 400, 800, 1450];

const needsAnotherAttempt = (result: TenantStripeEventApplyResult) =>
	!result.applied &&
	(result.reason === "contractNotReady" ||
		result.reason === "concurrentUpdate");

class StripeSubscriptionNotAcceptedError extends Error {
	constructor() {
		super("stripeSubscriptionNotAccepted");
		this.name = "StripeSubscriptionNotAcceptedError";
	}
}

const errorJson = (context: Context, code: string, status: ErrorStatus) =>
	context.json({ error: { code } }, status);

const billingSettingsUrl = (
	appBaseUrl: string,
	tenantSlug: string,
	checkout?: "success" | "cancel",
) =>
	`${appBaseUrl}/${tenantSlug}/settings/billing${checkout ? `?checkout=${checkout}` : ""}`;

const emptyContract = (tenantId: string): TenantContract => ({
	tenantId,
	planId: "",
	status: "awaitingPayment",
	currentPeriodStartIso: null,
	currentPeriodEndIso: null,
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	stripeCustomerId: null,
	stripeSubscriptionId: null,
	lastStripeEventAtIso: null,
});

const planIdOf = (body: unknown): string | null => {
	if (typeof body !== "object" || body === null) return null;
	const planId = (body as Record<string, unknown>).planId;
	return typeof planId === "string" ? planId : null;
};

const isStaleReservation = (startedAtIso: string, nowIso: string) =>
	Date.parse(nowIso) - Date.parse(startedAtIso) >=
	CHECKOUT_RESERVATION_STALE_MS;

export function createBillingRoutes(deps: BillingRouteDeps, auth: BillingAuth) {
	const routes = new Hono();

	const callerWithPermission = async (context: Context) => {
		const caller = await auth.requireAuth(context);
		if (!caller)
			return { error: errorJson(context, "invalidCredentials", 401) };
		if (!(await deps.requirePermission(context, "manageContract")))
			return { error: errorJson(context, "forbidden", 403) };
		return { caller };
	};

	routes.get("/billing", async (context) => {
		const checked = await callerWithPermission(context);
		if ("error" in checked) return checked.error;
		const tenantId = checked.caller.tenant.id;
		const payments = await deps.payments.listByTenant(tenantId);
		const contract = await deps.contracts.findByTenantId(tenantId);
		const paymentViews = payments.map((payment) => ({
			stripeInvoiceId: payment.stripeInvoiceId,
			result: payment.result,
			amountIncludingTaxYen: payment.amountIncludingTaxYen,
			occurredAtIso: payment.occurredAtIso,
		}));
		if (!contract)
			return context.json({ contract: null, payments: paymentViews });
		const hasPlan = contract.planId !== "";
		const plan = hasPlan
			? deps.plans.find((candidate) => candidate.id === contract.planId)
			: undefined;
		if (hasPlan && !plan) throw new Error("tenantContractPlanMissing");
		const includedMeetingMinutes = plan?.includedMeetingMinutes ?? 0;
		const usages =
			contract.currentPeriodStartIso === null
				? []
				: await deps.usages.listByPeriod(
						tenantId,
						contract.currentPeriodStartIso,
					);
		const usedMeetingMinutes = usages.reduce(
			(total, usage) => total + usage.usedMinutes,
			0,
		);
		return context.json({
			contract: {
				status: contract.status,
				planId: contract.planId,
				currentPeriodStartIso: contract.currentPeriodStartIso,
				currentPeriodEndIso: contract.currentPeriodEndIso,
				cancelRequestedAtIso: contract.cancelRequestedAtIso,
				deletionScheduledAtIso: contract.deletionScheduledAtIso,
				includedMeetingMinutes,
				monthlyAmountIncludingTaxYen: plan?.monthlyAmountIncludingTaxYen ?? 0,
				monthlyAmountExcludingTaxYen: plan?.monthlyAmountExcludingTaxYen ?? 0,
				usedMeetingMinutes,
				remainingMeetingMinutes: Math.max(
					0,
					includedMeetingMinutes - usedMeetingMinutes,
				),
			},
			payments: paymentViews,
		});
	});

	routes.post("/billing/checkout", async (context) => {
		const checked = await callerWithPermission(context);
		if ("error" in checked) return checked.error;
		const { caller } = checked;
		const planId = planIdOf(await context.req.json().catch(() => null));
		const plan = deps.plans.find((candidate) => candidate.id === planId);
		if (!plan) return errorJson(context, "invalidPlan", 422);
		if (!(await deps.userHasAgreedCurrentTerms(caller.user.id)))
			return errorJson(context, "termsNotAgreed", 403);
		const nowIso = deps.clock.nowIso();
		const existing = await deps.contracts.findByTenantId(caller.tenant.id);
		if (
			deps.isInvitedEmailAllowed &&
			!deps.isInvitedEmailAllowed(caller.user.email) &&
			(existing === null || existing.status === "awaitingPayment")
		)
			return context.json(
				{
					error: {
						code: "signUpNotAccepted",
						message: "現在、新規のお申し込みを受け付けていません。",
					},
				},
				403,
			);
		if (existing && !acceptsNewCheckout(existing, nowIso))
			return errorJson(context, "contractExists", 409);
		const current = await deps.checkouts.findByTenantId(caller.tenant.id);
		const currentSession = current?.stripeSessionId
			? await deps.stripe.retrieveCheckoutSession(current.stripeSessionId)
			: null;
		const reusedSessionUrl =
			currentSession?.status === "open" && currentSession.url !== null
				? currentSession.url
				: null;
		const latest = await deps.contracts.findByTenantId(caller.tenant.id);
		if (latest && !acceptsNewCheckout(latest, nowIso))
			return errorJson(context, "contractExists", 409);
		const nextContract = {
			...(latest ?? emptyContract(caller.tenant.id)),
			planId:
				reusedSessionUrl !== null && current !== null
					? current.planId
					: plan.id,
		};
		if (existing) {
			const saved = await deps.contracts.saveIfLastStripeEventIs(
				nextContract,
				existing.lastStripeEventAtIso,
			);
			if (!saved) return errorJson(context, "checkoutInProgress", 409);
		} else if (!(await deps.contracts.insertIfAbsent(nextContract)))
			return errorJson(context, "checkoutInProgress", 409);
		if (reusedSessionUrl !== null)
			return context.json({ url: reusedSessionUrl });
		if (currentSession?.status === "complete")
			return errorJson(context, "checkoutPaymentConfirming", 409);
		const reserving = current !== null && current.stripeSessionId === null;
		if (reserving && !isStaleReservation(current.startedAtIso, nowIso))
			return errorJson(context, "checkoutInProgress", 409);
		const attemptId =
			reserving && current.planId === plan.id
				? current.attemptId
				: deps.newId();
		const reserved = await deps.checkouts.reserve({
			tenantId: caller.tenant.id,
			expected:
				current === null
					? null
					: {
							attemptId: current.attemptId,
							stripeSessionId: current.stripeSessionId,
						},
			next: { planId: plan.id, attemptId, startedAtIso: nowIso },
		});
		if (!reserved) return errorJson(context, "checkoutInProgress", 409);
		const session = await deps.stripe.createCheckoutSession({
			tenantId: caller.tenant.id,
			productKey: STRIPE_PRODUCT_KEY,
			priceId: plan.stripePriceId,
			successUrl: billingSettingsUrl(
				deps.appBaseUrl,
				caller.tenant.slug,
				"success",
			),
			cancelUrl: billingSettingsUrl(
				deps.appBaseUrl,
				caller.tenant.slug,
				"cancel",
			),
			idempotencyKey: attemptId,
		});
		const attached = await deps.checkouts.attachStripeSession({
			tenantId: caller.tenant.id,
			attemptId,
			stripeSessionId: session.id,
		});
		if (!attached) return errorJson(context, "checkoutInProgress", 409);
		return context.json({ url: session.url });
	});

	routes.post("/billing/cancel", async (context) => {
		const checked = await callerWithPermission(context);
		if ("error" in checked) return checked.error;
		const tenantId = checked.caller.tenant.id;
		const contract = await deps.contracts.findByTenantId(tenantId);
		if (contract?.status === "cancelScheduled")
			return context.json({ status: "cancelScheduled" });
		if (
			!contract ||
			contract.stripeSubscriptionId === null ||
			(contract.status !== "active" && contract.status !== "paymentFailed")
		)
			return errorJson(context, "contractNotCancellable", 409);
		await deps.stripe.setSubscriptionCancelAtPeriodEnd({
			subscriptionId: contract.stripeSubscriptionId,
			cancelAtPeriodEnd: true,
			idempotencyKey: deps.newId(),
		});
		const current = await deps.contracts.findByTenantId(tenantId);
		const saved =
			current !== null &&
			current.status !== "ended" &&
			(await deps.contracts.saveIfLastStripeEventIs(
				{
					...current,
					status:
						current.status === "paymentFailed"
							? "paymentFailed"
							: "cancelScheduled",
					cancelRequestedAtIso: deps.clock.nowIso(),
				},
				contract.lastStripeEventAtIso,
			));
		if (!saved) {
			const latest = await deps.contracts.findByTenantId(tenantId);
			if (latest?.status === "ended") return context.json({ status: "ended" });
			return errorJson(context, "contractConflict", 409);
		}
		if (deps.tenantAudit)
			await deps.tenantAudit(
				tenantAuditEntry(context, {
					tenantId,
					userId: checked.caller.user.id,
					action: "contractCancel",
					targetType: "contract",
					targetId: tenantId,
				}),
			);
		return context.json({ status: "cancelScheduled" });
	});

	routes.post("/billing/cancel/withdraw", async (context) => {
		const checked = await callerWithPermission(context);
		if ("error" in checked) return checked.error;
		const tenantId = checked.caller.tenant.id;
		const contract = await deps.contracts.findByTenantId(tenantId);
		if (
			contract?.cancelRequestedAtIso === null &&
			(contract.status === "active" || contract.status === "paymentFailed")
		)
			return context.json({ status: "active" });
		if (
			(contract?.status !== "cancelScheduled" &&
				contract?.status !== "paymentFailed") ||
			contract.stripeSubscriptionId === null
		)
			return errorJson(context, "cancellationNotScheduled", 409);
		await deps.stripe.setSubscriptionCancelAtPeriodEnd({
			subscriptionId: contract.stripeSubscriptionId,
			cancelAtPeriodEnd: false,
			idempotencyKey: deps.newId(),
		});
		const current = await deps.contracts.findByTenantId(tenantId);
		const saved =
			current !== null &&
			current.status !== "ended" &&
			(await deps.contracts.saveIfLastStripeEventIs(
				{
					...current,
					status:
						current.status === "paymentFailed" ? "paymentFailed" : "active",
					cancelRequestedAtIso: null,
				},
				contract.lastStripeEventAtIso,
			));
		if (!saved) {
			const latest = await deps.contracts.findByTenantId(tenantId);
			if (latest?.status === "ended") return context.json({ status: "ended" });
			return errorJson(context, "contractConflict", 409);
		}
		if (deps.tenantAudit)
			await deps.tenantAudit(
				tenantAuditEntry(context, {
					tenantId,
					userId: checked.caller.user.id,
					action: "contractWithdraw",
					targetType: "contract",
					targetId: tenantId,
				}),
			);
		return context.json({ status: "active" });
	});

	routes.post("/billing/portal", async (context) => {
		const checked = await callerWithPermission(context);
		if ("error" in checked) return checked.error;
		const contract = await deps.contracts.findByTenantId(
			checked.caller.tenant.id,
		);
		if (!contract || contract.stripeCustomerId === null)
			return errorJson(context, "noCustomer", 409);
		const session = await deps.stripe.createPortalSession({
			customerId: contract.stripeCustomerId,
			returnUrl: billingSettingsUrl(
				deps.appBaseUrl,
				checked.caller.tenant.slug,
			),
		});
		return context.json({ url: session.url });
	});

	return routes;
}

export function createStripeWebhookRoutes(deps: StripeWebhookRouteDeps) {
	const routes = new Hono();
	routes.post("/stripe/webhook", async (context) => {
		const rawBody = await context.req.text();
		const verified = await verifyStripeWebhookSignature({
			header: context.req.header("stripe-signature") ?? null,
			rawBody,
			secret: deps.webhookSecret,
			nowSeconds: Math.floor(Date.parse(deps.clock.nowIso()) / 1000),
		});
		if (!verified) return errorJson(context, "invalidSignature", 400);
		let event: TenantStripeEvent;
		try {
			event = parseStripeWebhookEvent(JSON.parse(rawBody));
		} catch {
			return errorJson(context, "invalidEvent", 400);
		}
		const tenantAudit = deps.tenantAudit;
		const recordContractChange = tenantAudit
			? ({
					tenantId,
					action,
				}: {
					tenantId: string;
					action: TenantAuditAction;
				}) =>
					tenantAudit({
						tenantId,
						userId: null,
						action,
						targetType: "contract",
						targetId: tenantId,
						clientIp: null,
					})
			: undefined;
		const apply = () =>
			TenantStripeEventApply(
				{
					contracts: deps.contracts,
					checkouts: deps.checkouts,
					payments: deps.payments,
					stripeEvents: deps.stripeEvents,
					clock: deps.clock,
					recordContractChange,
				},
				event,
			);
		let result = await apply();
		for (const delayMs of STRIPE_EVENT_RETRY_DELAYS_MS) {
			if (!needsAnotherAttempt(result)) break;
			await deps.waitMilliseconds(delayMs);
			result = await apply();
		}
		if (result.applied) return context.json({ received: true });
		if (result.reason === "subscriptionNotAccepted") {
			await deps.stripe.cancelSubscription({
				subscriptionId: result.subscriptionId,
				idempotencyKey: `cancel-${event.id}`,
			});
			await OperatorErrorNotify(deps.operatorErrors, {
				method: "POST",
				routePath: "/api/stripe/webhook",
				error: new StripeSubscriptionNotAcceptedError(),
				occurredAtIso: deps.clock.nowIso(),
				detail: `Stripe のサブスクリプション ${result.subscriptionId} は、契約が受け付けられない状態で支払いが完了したため Stripe で取り消しました。返金は自動では行っていません。`,
				stripeEvent: { type: event.type, id: event.id },
			});
			return context.json({ received: true });
		}
		if (needsAnotherAttempt(result))
			return errorJson(context, "stripeEventRetry", 503);
		return context.json({ received: true });
	});
	return routes;
}
