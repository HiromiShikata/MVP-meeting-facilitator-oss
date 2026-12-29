export type BillingContractStatus =
	"awaitingPayment" | "active" | "paymentFailed" | "cancelScheduled" | "ended";

export type BillingContract = {
	status: BillingContractStatus;
	planId: string;
	currentPeriodStartIso: string | null;
	currentPeriodEndIso: string | null;
	cancelRequestedAtIso: string | null;
	deletionScheduledAtIso: string | null;
	includedMeetingMinutes: number;
	monthlyAmountIncludingTaxYen: number;
	monthlyAmountExcludingTaxYen: number;
	usedMeetingMinutes: number;
	remainingMeetingMinutes: number;
};

export type BillingPayment = {
	stripeInvoiceId: string;
	result: "succeeded" | "failed";
	amountIncludingTaxYen: number;
	occurredAtIso: string;
};

export type BillingResponse = {
	contract: BillingContract | null;
	payments: BillingPayment[];
};

export type BillingActions = {
	cancel: boolean;
	withdraw: boolean;
	portal: boolean;
	checkout: boolean;
};

export const billingActionsOf = (
	status: BillingContractStatus | null,
): BillingActions => ({
	cancel: status === "active",
	withdraw: status === "cancelScheduled",
	portal:
		status === "active" ||
		status === "cancelScheduled" ||
		status === "paymentFailed",
	checkout: status === "awaitingPayment" || status === "ended",
});

export const usageRatio = (usedMinutes: number, includedMinutes: number) =>
	includedMinutes === 0 ? 0 : Math.min(1, usedMinutes / includedMinutes);

export const hoursLabel = (minutes: number) =>
	String(Number((minutes / 60).toFixed(1)));

export const nextRenewalIso = (periodEndIso: string) =>
	new Date(Date.parse(periodEndIso) + 1).toISOString();

export const yenLabel = (amountYen: number) =>
	`${amountYen.toLocaleString("ja-JP")}円`;
