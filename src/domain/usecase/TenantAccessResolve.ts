import type { TenantContract } from "../entity/TenantContract";

export type TenantAccess = {
	meetingsAndBots: boolean;
	billingAndExport: boolean;
};

export function TenantAccessResolve(input: {
	contract: TenantContract | null;
	nowIso: string;
}): TenantAccess {
	const contract = input.contract;
	if (!contract) return { meetingsAndBots: true, billingAndExport: true };
	switch (contract.status) {
		case "active":
		case "cancelScheduled":
			return { meetingsAndBots: true, billingAndExport: true };
		case "awaitingPayment":
		case "paymentFailed":
			return { meetingsAndBots: false, billingAndExport: true };
		case "ended": {
			const deletionScheduledAtIso = contract.deletionScheduledAtIso;
			return {
				meetingsAndBots: false,
				billingAndExport:
					deletionScheduledAtIso !== null &&
					input.nowIso < deletionScheduledAtIso,
			};
		}
	}
}
