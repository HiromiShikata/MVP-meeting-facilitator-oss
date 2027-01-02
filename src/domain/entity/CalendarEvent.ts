export type CalendarEventAttendee = {
	email: string;
	displayName: string | null;
};
export type CalendarEvent = {
	calendarEventId: string;
	cancelled: boolean;
	allDay: boolean;
	title: string | null;
	startsAt: string | null;
	endsAt: string | null;
	meetUrl: string | null;
	organizerEmail: string | null;
	attendees: CalendarEventAttendee[];
};
