import type { BillingContract } from "../../settings-billing/domain/BillingView";

export type TenantAccessStopKind = "paymentFailed" | "ended";

export const tenantAccessStopKindOf = (
	contract: BillingContract | null,
): TenantAccessStopKind | null => {
	if (contract === null) return null;
	switch (contract.status) {
		case "active":
		case "cancelScheduled":
			return null;
		case "paymentFailed":
		case "awaitingPayment":
			return "paymentFailed";
		case "ended":
			return "ended";
	}
};
