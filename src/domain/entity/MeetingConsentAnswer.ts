export type MeetingConsentAnswer = {
	id: string;
	requestId: string;
	text: string | null;
	judgement: "granted" | "refused" | "unknown";
	speakerName: string | null;
	answeredAt: string;
};
