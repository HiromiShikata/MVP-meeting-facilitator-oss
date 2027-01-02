import type { TenantContract } from "../entity/TenantContract";
import type { TenantUsageRepository } from "./adapter-interface/repository/TenantUsageRepository";

export type TenantUsageAddResult =
	| { counted: true; usedMinutes: number }
	| { counted: false; reason: "noContract" | "alreadyCounted" };

export async function TenantUsageAdd(
	deps: { usages: TenantUsageRepository },
	input: {
		contract: TenantContract | null;
		meetingId: string;
		botSessionSeconds: number[];
	},
): Promise<TenantUsageAddResult> {
	const contract = input.contract;
	if (!contract) return { counted: false, reason: "noContract" };
	if (contract.currentPeriodStartIso === null)
		throw new Error("tenantContractPeriodStartMissing");
	const usedMinutes = input.botSessionSeconds
		.map((seconds) => Math.ceil(seconds / 60))
		.reduce((total, minutes) => total + minutes, 0);
	const added = await deps.usages.add({
		tenantId: contract.tenantId,
		periodStartIso: contract.currentPeriodStartIso,
		meetingId: input.meetingId,
		usedMinutes,
	});
	return added
		? { counted: true, usedMinutes }
		: { counted: false, reason: "alreadyCounted" };
}
