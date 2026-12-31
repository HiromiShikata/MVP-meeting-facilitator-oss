export type TenantPayment = {
	stripeInvoiceId: string;
	tenantId: string;
	stripeSubscriptionId: string;
	result: "succeeded" | "failed";
	amountIncludingTaxYen: number;
	occurredAtIso: string;
};
