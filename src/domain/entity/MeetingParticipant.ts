export type MeetingParticipant = {
	meetingId: string;
	name: string;
	email: string;
	side: "internal" | "external";
};
