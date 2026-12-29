export type MeetingRecording = {
	meetingId: string;
	objectKey: string;
	thumbnailKey: string | null;
	durationSeconds: number | null;
	sizeBytes: number;
};
