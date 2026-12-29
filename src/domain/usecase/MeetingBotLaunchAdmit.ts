import type { Meeting } from "../entity/Meeting";
import type { Plan } from "../entity/Plan";
import type { TenantContractRepository } from "./adapter-interface/repository/TenantContractRepository";
import type { TenantMeetingMinuteReservationRepository } from "./adapter-interface/repository/TenantMeetingMinuteReservationRepository";
import type { TenantUsageRepository } from "./adapter-interface/repository/TenantUsageRepository";
import { TenantAccessResolve } from "./TenantAccessResolve";
import { TenantMeetingAdmissionJudge } from "./TenantMeetingAdmissionJudge";

const MILLISECONDS_PER_MINUTE = 60 * 1000;
const RESERVATION_RETENTION_MS = 24 * 60 * MILLISECONDS_PER_MINUTE;

export type MeetingBotLaunchAdmitResult =
	| { admitted: true; reservedMinutes: number | null }
	| {
			admitted: false;
			reason: "accessStopped" | "includedMeetingMinutesReached";
	  };

export async function MeetingBotLaunchAdmit(
	deps: {
		contracts: Pick<TenantContractRepository, "findByTenantId">;
		plans: Plan[];
		usages: TenantUsageRepository;
		meetingMinuteReservations: TenantMeetingMinuteReservationRepository;
	},
	input: {
		meeting: Pick<Meeting, "id" | "tenantId" | "startsAt" | "endsAt">;
		nowIso: string;
	},
): Promise<MeetingBotLaunchAdmitResult> {
	const contract = await deps.contracts.findByTenantId(input.meeting.tenantId);
	if (!contract) return { admitted: true, reservedMinutes: null };
	if (!TenantAccessResolve({ contract, nowIso: input.nowIso }).meetingsAndBots)
		return { admitted: false, reason: "accessStopped" };
	const plan =
		deps.plans.find((candidate) => candidate.id === contract.planId) ?? null;
	if (!plan) throw new Error("tenantContractPlanMissing");
	const periodStartIso = contract.currentPeriodStartIso;
	if (periodStartIso === null)
		throw new Error("tenantContractPeriodStartMissing");
	const usages = await deps.usages.listByPeriod(
		contract.tenantId,
		periodStartIso,
	);
	const judgement = TenantMeetingAdmissionJudge({
		contract,
		plan,
		usages,
		nowIso: input.nowIso,
	});
	if (!judgement.admitted) return { admitted: false, reason: judgement.reason };
	const reservedMinutes = Math.ceil(
		(Date.parse(input.meeting.endsAt) - Date.parse(input.meeting.startsAt)) /
			MILLISECONDS_PER_MINUTE,
	);
	const expiresAtIso = new Date(
		Date.parse(input.meeting.endsAt) + RESERVATION_RETENTION_MS,
	).toISOString();
	const reserved = await deps.meetingMinuteReservations.reserve(
		{
			tenantId: contract.tenantId,
			periodStartIso,
			meetingId: input.meeting.id,
			reservedMinutes,
			expiresAtIso,
		},
		plan.includedMeetingMinutes,
		input.nowIso,
	);
	return reserved
		? { admitted: true, reservedMinutes }
		: { admitted: false, reason: "includedMeetingMinutesReached" };
}
