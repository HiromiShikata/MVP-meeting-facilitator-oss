export interface InterviewLiveTranscriptSink {
	append(
		lines: {
			speaker: "visitor" | "applicant";
			text: string;
			spokenAtIso: string;
		}[],
	): Promise<void>;
	refuse(): Promise<void>;
}
