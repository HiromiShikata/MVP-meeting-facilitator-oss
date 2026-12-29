export type MeetingMinutesContent = {
	summary: string[];
	decisions: string[];
	openItems: string[];
	nextActions: string[];
};
export type MeetingMinutesRevision = {
	id: string;
	meetingId: string;
	version: number;
	state: "draft" | "confirmed";
	content: MeetingMinutesContent;
	createdAt: string;
	createdByUserId: string | null;
};
