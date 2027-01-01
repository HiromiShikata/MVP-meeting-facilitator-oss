import type { CalendarInvitationReceiver } from "../../../domain/usecase/adapter-interface/repository/CalendarSync";
import type {
	TenantRepository,
	MeetingRepository,
	MeetingFacilitatorRepository,
	OrganizationRepository,
	UserRepository,
} from "../../../domain/usecase/adapter-interface/repository";
import type { CalendarInvitation } from "../../../domain/entity/CalendarInvitation";
import { MeetingInvitationStore } from "../../../domain/usecase/MeetingInvitationStore";
import { MeetingInvitationCancel } from "../../../domain/usecase/MeetingInvitationCancel";
export function CalendarInvitationMeetingReceiver(deps: {
	botAddress?: string;
	tenants: TenantRepository;
	meetings: MeetingRepository;
	facilitators: MeetingFacilitatorRepository;
	users: UserRepository;
	organizations: OrganizationRepository;
}): CalendarInvitationReceiver {
	const cancel = new MeetingInvitationCancel(deps);
	return {
		async receive(invitation: CalendarInvitation) {
			if (!deps.botAddress) throw new Error("MEETING_BOT_ADDRESS");
			const store = new MeetingInvitationStore({
				...deps,
				botAddress: deps.botAddress,
			});
			const result = await store.run(invitation);
			if (result.outcome !== "stored")
				throw new Error(
					`calendar event ${invitation.calendarEventId}: ${result.outcome}`,
				);
		},
		cancelByCalendarEventId: (calendarEventId) => cancel.run(calendarEventId),
	};
}
