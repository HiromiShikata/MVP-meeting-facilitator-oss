export const MeetingCameraImageUnavailableReasons = [
	"fetchFailed",
	"unsupportedFormat",
] as const;
export type MeetingCameraImageUnavailableReason =
	(typeof MeetingCameraImageUnavailableReasons)[number];
