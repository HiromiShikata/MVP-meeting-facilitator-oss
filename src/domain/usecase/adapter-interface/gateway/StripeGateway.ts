export type StripeCheckoutSessionStatus = "open" | "complete" | "expired";

export interface StripeGateway {
	createCheckoutSession(input: {
		tenantId: string;
		productKey: string;
		priceId: string;
		successUrl: string;
		cancelUrl: string;
		idempotencyKey: string;
	}): Promise<{ id: string; url: string }>;
	retrieveCheckoutSession(sessionId: string): Promise<{
		id: string;
		status: StripeCheckoutSessionStatus;
		url: string | null;
	}>;
	setSubscriptionCancelAtPeriodEnd(input: {
		subscriptionId: string;
		cancelAtPeriodEnd: boolean;
		idempotencyKey: string;
	}): Promise<void>;
	cancelSubscription(input: {
		subscriptionId: string;
		idempotencyKey: string;
	}): Promise<void>;
	createPortalSession(input: {
		customerId: string;
		returnUrl: string;
	}): Promise<{ url: string }>;
}
