import { apiRequest } from "../../../../adapter/repository/http/apiRequest";

export const cancelBilling = () =>
	apiRequest<{ status: string }>("/billing/cancel", {
		method: "POST",
	});

export const withdrawBillingCancel = () =>
	apiRequest<{ status: string }>("/billing/cancel/withdraw", {
		method: "POST",
	});

export const openBillingPortal = () =>
	apiRequest<{ url: string }>("/billing/portal", { method: "POST" });

export const startBillingCheckout = (planId: string) =>
	apiRequest<{ url: string }>("/billing/checkout", {
		method: "POST",
		body: JSON.stringify({ planId }),
	});
