import type { TenantAccessStop } from "../entity/TenantAccessStop";
import type { TenantContract } from "../entity/TenantContract";

export function TenantAccessStopFind(
	contract: TenantContract | null,
): TenantAccessStop | null {
	if (contract === null) return null;
	switch (contract.status) {
		case "active":
		case "cancelScheduled":
			return null;
		case "awaitingPayment":
		case "paymentFailed":
			return { kind: "paymentFailed", deletionScheduledAtIso: null };
		case "ended":
			return {
				kind: "ended",
				deletionScheduledAtIso: contract.deletionScheduledAtIso,
			};
	}
}
