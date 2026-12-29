import type {
	TenantRepository,
	MeetingRepository,
} from "./adapter-interface/repository";
export class MeetingInvitationCancel {
	constructor(
		private readonly deps: {
			tenants: Pick<TenantRepository, "list">;
			meetings: Pick<
				MeetingRepository,
				"findByCalendarEventId" | "saveFromInvitation"
			>;
		},
	) {}
	async run(calendarEventId: string): Promise<void> {
		for (const tenant of await this.deps.tenants.list()) {
			const meeting = await this.deps.meetings.findByCalendarEventId(
				tenant.id,
				calendarEventId,
			);
			if (meeting?.status !== "scheduled") continue;
			await this.deps.meetings.saveFromInvitation({
				...meeting,
				status: "notJoining",
				facilitatorId: null,
			});
		}
	}
}
