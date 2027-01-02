import type {
	TenantRepository,
	MeetingBotCandidateRepository,
} from "./adapter-interface/repository";
import type { TenantContractRepository } from "./adapter-interface/repository/TenantContractRepository";
import type { TenantMeetingMinuteReservationRepository } from "./adapter-interface/repository/TenantMeetingMinuteReservationRepository";
import type { TenantUsageRepository } from "./adapter-interface/repository/TenantUsageRepository";
import type { MeetingBotStarter } from "./adapter-interface/MeetingBotStarter";
import type { Plan } from "../entity/Plan";
import { MEETING_BOT_LAUNCH_WINDOW_MS } from "../entity/MeetingBotLaunchWindow";
import { MeetingBotLaunchAdmit } from "./MeetingBotLaunchAdmit";
import type { MeetingBotFailureRecord } from "./MeetingBotFailureRecord";

export class MeetingBotDueLaunch {
	constructor(
		private readonly deps: {
			meetings: MeetingBotCandidateRepository;
			tenants: Pick<TenantRepository, "list">;
			contracts: Pick<TenantContractRepository, "findByTenantId">;
			plans: Plan[];
			usages: TenantUsageRepository;
			meetingMinuteReservations: TenantMeetingMinuteReservationRepository;
			bots: MeetingBotStarter;
			failures: MeetingBotFailureRecord;
		},
	) {}
	async run(now: Date): Promise<void> {
		const meetings = await this.deps.meetings.listScheduledForBot({
			startsAtOrBefore: new Date(
				now.getTime() + MEETING_BOT_LAUNCH_WINDOW_MS,
			).toISOString(),
			endsAfter: now.toISOString(),
		});
		const tenants = new Map(
			(await this.deps.tenants.list()).map((tenant) => [tenant.id, tenant]),
		);
		const nowIso = now.toISOString();
		const failures: unknown[] = [];
		for (const meeting of meetings) {
			if (tenants.get(meeting.tenantId)?.status !== "active") continue;
			let admission: Awaited<ReturnType<typeof MeetingBotLaunchAdmit>>;
			try {
				admission = await MeetingBotLaunchAdmit(this.deps, {
					meeting,
					nowIso,
				});
			} catch (error) {
				failures.push(error);
				continue;
			}
			if (!admission.admitted) {
				if (admission.reason === "includedMeetingMinutesReached")
					await this.recordFailure(meeting.id, failures);
				continue;
			}
			try {
				await this.deps.bots.start({
					meetingId: meeting.id,
					endsAt: meeting.endsAt,
				});
			} catch (error) {
				failures.push(error);
				await this.releaseReservation(meeting.id, failures);
			}
		}
		if (failures.length > 0)
			throw new AggregateError(failures, "Meeting bot launches failed");
	}
	private async recordFailure(meetingId: string, failures: unknown[]) {
		try {
			await this.deps.failures.run(meetingId, "includedMeetingMinutesReached");
		} catch (error) {
			failures.push(error);
		}
	}
	private async releaseReservation(meetingId: string, failures: unknown[]) {
		try {
			await this.deps.meetingMinuteReservations.release(meetingId);
		} catch (error) {
			failures.push(error);
		}
	}
}
