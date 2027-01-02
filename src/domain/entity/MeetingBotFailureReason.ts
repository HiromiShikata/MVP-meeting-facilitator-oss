export const MeetingBotFailureReasons = [
	"includedMeetingMinutesReached",
] as const;
export type MeetingBotFailureReason = (typeof MeetingBotFailureReasons)[number];
