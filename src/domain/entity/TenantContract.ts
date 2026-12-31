export type TenantContractStatus =
	"awaitingPayment" | "active" | "paymentFailed" | "cancelScheduled" | "ended";

export type TenantContract = {
	tenantId: string;
	planId: string;
	status: TenantContractStatus;
	currentPeriodStartIso: string | null;
	currentPeriodEndIso: string | null;
	cancelRequestedAtIso: string | null;
	deletionScheduledAtIso: string | null;
	stripeCustomerId: string | null;
	stripeSubscriptionId: string | null;
	lastStripeEventAtIso: string | null;
	stoppedAtIso?: string | null;
};
