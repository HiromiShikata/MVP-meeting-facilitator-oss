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
	lastSubscriptionEventAtIso?: string | null;
	lastPeriodEventAtIso?: string | null;
	cancelResumedAtIso?: string | null;
	cancelRequestTimesIso?: string[];
	revision?: number;
};
