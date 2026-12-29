import type { CalendarEventAttendee } from "./CalendarEvent";
export type CalendarInvitation = {
	tenantSlug: string;
	calendarEventId: string;
	title: string;
	startsAt: string;
	endsAt: string;
	meetUrl: string;
	organizerEmail: string;
	attendees: CalendarEventAttendee[];
	cancelled: boolean;
};
export type CalendarInvitationSkipReason =
	| "tenantNotFound"
	| "tenantAmbiguous"
	| "tenantStopped"
	| "meetUrlMissing"
	| "allDayEvent"
	| "detailsMissing";
