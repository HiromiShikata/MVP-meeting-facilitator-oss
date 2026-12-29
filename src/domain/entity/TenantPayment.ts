export type TenantPayment = {
	stripeInvoiceId: string;
	tenantId: string;
	result: "succeeded" | "failed";
	amountIncludingTaxYen: number;
	occurredAtIso: string;
};
