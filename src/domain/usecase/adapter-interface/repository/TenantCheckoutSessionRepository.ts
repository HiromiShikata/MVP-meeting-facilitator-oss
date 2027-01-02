import type { TenantCheckoutSession } from "../../../entity/TenantCheckoutSession";

export interface TenantCheckoutSessionRepository {
	findByTenantId(tenantId: string): Promise<TenantCheckoutSession | null>;
	reserve(input: {
		tenantId: string;
		expected: {
			attemptId: string;
			stripeSessionId: string | null;
		} | null;
		next: {
			planId: string;
			attemptId: string;
			startedAtIso: string;
		};
	}): Promise<boolean>;
	attachStripeSession(input: {
		tenantId: string;
		attemptId: string;
		stripeSessionId: string;
	}): Promise<boolean>;
	settleStripeSession(input: {
		tenantId: string;
		stripeSessionId: string;
	}): Promise<boolean>;
}
