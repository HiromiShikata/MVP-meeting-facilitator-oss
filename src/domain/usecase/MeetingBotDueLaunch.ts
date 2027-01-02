import type {
	TenantRepository,
	MeetingBotCandidateRepository,
} from "./adapter-interface/repository";
import type { MeetingBotStarter } from "./adapter-interface/MeetingBotStarter";
import { MEETING_BOT_LAUNCH_WINDOW_MS } from "../entity/MeetingBotLaunchWindow";
export class MeetingBotDueLaunch {
	constructor(
		private readonly deps: {
			meetings: MeetingBotCandidateRepository;
			tenants: Pick<TenantRepository, "list">;
			bots: MeetingBotStarter;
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
		const failures: unknown[] = [];
		for (const meeting of meetings) {
			if (tenants.get(meeting.tenantId)?.status !== "active") continue;
			try {
				await this.deps.bots.start({
					meetingId: meeting.id,
					endsAt: meeting.endsAt,
				});
			} catch (error) {
				failures.push(error);
			}
		}
		if (failures.length > 0)
			throw new AggregateError(failures, "Meeting bot launches failed");
	}
}
