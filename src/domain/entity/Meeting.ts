import type { MeetingStatus } from "./MeetingStatus";
export type Meeting = {
	id: string;
	tenantId: string;
	organizationId: string;
	calendarEventId: string;
	title: string;
	startsAt: string;
	endsAt: string;
	meetUrl: string;
	status: MeetingStatus;
	facilitatorId: string | null;
	startedAtIso?: string | null;
};
