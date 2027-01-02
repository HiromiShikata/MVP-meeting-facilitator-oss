import type { TenantContract } from "../entity/TenantContract";
import type { TenantContractRepository } from "./adapter-interface/repository/TenantContractRepository";

export async function TenantContractStart(
	deps: { contracts: TenantContractRepository },
	tenantId: string,
): Promise<void> {
	if (await deps.contracts.findByTenantId(tenantId)) return;
	const contract: TenantContract = {
		tenantId,
		planId: "",
		status: "awaitingPayment",
		currentPeriodStartIso: null,
		currentPeriodEndIso: null,
		cancelRequestedAtIso: null,
		deletionScheduledAtIso: null,
		stripeCustomerId: null,
		stripeSubscriptionId: null,
		lastStripeEventAtIso: null,
	};
	await deps.contracts.insertIfAbsent(contract);
}
