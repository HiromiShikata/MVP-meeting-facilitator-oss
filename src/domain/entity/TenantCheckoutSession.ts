export type TenantCheckoutSession = {
	tenantId: string;
	planId: string;
	attemptId: string;
	stripeSessionId: string | null;
	startedAtIso: string;
};
