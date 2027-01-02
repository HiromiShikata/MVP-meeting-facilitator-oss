import type { TenantContract } from "../entity/TenantContract";

export const acceptsNewCheckout = (contract: TenantContract, nowIso: string) =>
	contract.status === "awaitingPayment" ||
	(contract.status === "ended" &&
		contract.deletionScheduledAtIso !== null &&
		nowIso < contract.deletionScheduledAtIso);
