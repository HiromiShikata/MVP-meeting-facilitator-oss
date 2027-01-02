import type { Plan } from "../entity/Plan";
import type { TenantContract } from "../entity/TenantContract";
import type { TenantUsage } from "../entity/TenantUsage";
import { TenantAccessResolve } from "./TenantAccessResolve";

export type TenantMeetingAdmission =
	| { admitted: true; reason: "noContract" | "admitted" }
	| {
			admitted: false;
			reason: "accessStopped" | "includedMeetingMinutesReached";
	  };

export function TenantMeetingAdmissionJudge(input: {
	contract: TenantContract | null;
	plan: Plan | null;
	usages: TenantUsage[];
	nowIso: string;
}): TenantMeetingAdmission {
	const contract = input.contract;
	if (!contract) return { admitted: true, reason: "noContract" };
	if (!input.plan) throw new Error("tenantContractPlanMissing");
	if (!TenantAccessResolve({ contract, nowIso: input.nowIso }).meetingsAndBots)
		return { admitted: false, reason: "accessStopped" };
	const usedMinutes = input.usages
		.filter(
			(usage) =>
				usage.tenantId === contract.tenantId &&
				usage.periodStartIso === contract.currentPeriodStartIso,
		)
		.reduce((total, usage) => total + usage.usedMinutes, 0);
	if (usedMinutes >= input.plan.includedMeetingMinutes)
		return { admitted: false, reason: "includedMeetingMinutesReached" };
	return { admitted: true, reason: "admitted" };
}
