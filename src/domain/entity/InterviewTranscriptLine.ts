export type InterviewTranscriptLine = {
	bookingId: string;
	sequence: number;
	speaker: "visitor" | "applicant";
	text: string;
	spokenAtIso: string;
};
