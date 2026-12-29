export type MeetingConsentRequest = {
	id: string;
	meetingId: string;
	target: "recordingAndTranscription" | "transcription";
	text: string;
	askedAt: string;
};
