export type MeetingStatus =
	| "scheduled"
	| "waitingAdmission"
	| "askingConsent"
	| "recordingAndTranscribing"
	| "transcribing"
	| "completedRecordingAndTranscript"
	| "completedTranscriptOnly"
	| "refused"
	| "consentUnconfirmed"
	| "stoppedAndDeleted"
	| "notAdmitted"
	| "notHeld"
	| "failed"
	| "notJoining";
export const MeetingBotReportableStatuses = [
	"askingConsent",
	"recordingAndTranscribing",
	"transcribing",
	"refused",
	"stoppedAndDeleted",
] as const satisfies readonly MeetingStatus[];
export const MeetingTerminalStatuses = [
	"refused",
	"stoppedAndDeleted",
] as const;
const labels: Record<MeetingStatus, string> = {
	scheduled: "予定",
	waitingAdmission: "入室待ち",
	askingConsent: "確認中",
	recordingAndTranscribing: "録画と文字起こし中",
	transcribing: "文字起こし中",
	completedRecordingAndTranscript: "完了（録画と文字起こし）",
	completedTranscriptOnly: "完了（文字起こしのみ）",
	refused: "断られた",
	consentUnconfirmed: "許可を確かめられず",
	stoppedAndDeleted: "途中で停止",
	notAdmitted: "入室できなかった",
	notHeld: "開かれなかった",
	failed: "記録できませんでした",
	notJoining: "参加しない",
};
export const MeetingStatusLabelGet = (status: MeetingStatus) => labels[status];
