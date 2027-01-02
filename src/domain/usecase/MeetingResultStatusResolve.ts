import type { MeetingStatus } from "../entity/MeetingStatus";
export function MeetingResultStatusResolve(input: {
	exitCode: number;
	admitted: boolean;
	consents: {
		target: "recordingAndTranscription" | "transcription";
		judgement: "granted" | "refused" | "unknown";
	}[];
	transcriptReceived: boolean;
	recordingReceived: boolean;
}): MeetingStatus {
	const granted = input.consents.find((c) => c.judgement === "granted");
	if (granted && !input.transcriptReceived) return "stoppedAndDeleted";
	if (
		granted?.target === "recordingAndTranscription" &&
		input.recordingReceived
	)
		return "completedRecordingAndTranscript";
	if (granted && input.transcriptReceived) return "completedTranscriptOnly";
	if (input.consents.some((c) => c.judgement === "refused")) return "refused";
	if (input.consents.length) return "consentUnconfirmed";
	return input.admitted && input.exitCode === 0
		? "consentUnconfirmed"
		: input.admitted
			? "notHeld"
			: "notAdmitted";
}
