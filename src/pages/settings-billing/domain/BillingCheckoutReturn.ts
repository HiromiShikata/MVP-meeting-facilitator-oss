import type { BillingContract } from "./BillingView";

export type CheckoutReturn = "success" | "cancel";

export const checkoutReturnOf = (search: string): CheckoutReturn | null => {
	const value = new URLSearchParams(search).get("checkout");
	return value === "success" || value === "cancel" ? value : null;
};

export const isPaymentPending = (contract: BillingContract | null) =>
	contract?.status === "awaitingPayment" ||
	contract?.status === "paymentFailed";

export const CONFIRMATION_POLL_INTERVAL_MS = 3000;
export const CONFIRMATION_LIMIT_MS = 120000;
