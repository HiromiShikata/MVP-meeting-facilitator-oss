export type MeetingTranscriptLine = {
	meetingId: string;
	sequence: number;
	spokenAt: string;
	speaker: string | null;
	text: string;
};
