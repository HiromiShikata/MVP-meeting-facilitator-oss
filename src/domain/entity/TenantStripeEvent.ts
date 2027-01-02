export const STRIPE_PRODUCT_KEY = "meeting-facilitator";

type StripeEventBinding = {
	productKey: string | null;
	tenantId: string | null;
};

type StripeSubscriptionEventBinding = StripeEventBinding & {
	subscriptionId: string;
};

export type TenantStripeEvent =
	| (StripeSubscriptionEventBinding & {
			id: string;
			createdAtIso: string;
			type: "checkout.session.completed";
			customerId: string;
			stripeSessionId: string;
	  })
	| (StripeSubscriptionEventBinding & {
			id: string;
			createdAtIso: string;
			type: "invoice.paid";
			invoiceId: string;
			amountDueYen: number;
			periodStartIso: string;
			periodEndIso: string;
	  })
	| (StripeSubscriptionEventBinding & {
			id: string;
			createdAtIso: string;
			type: "invoice.payment_failed";
			invoiceId: string;
			amountDueYen: number;
	  })
	| (StripeSubscriptionEventBinding & {
			id: string;
			createdAtIso: string;
			type: "customer.subscription.updated";
			cancelAtPeriodEnd: boolean;
			currentPeriodEndIso: string | null;
	  })
	| (StripeSubscriptionEventBinding & {
			id: string;
			createdAtIso: string;
			type: "customer.subscription.deleted";
			currentPeriodEndIso: string | null;
	  })
	| {
			id: string;
			createdAtIso: string;
			type: "unhandled";
	  };

export type TenantStripeEventRecord = {
	eventId: string;
	tenantId: string | null;
	processedAtIso: string;
};
