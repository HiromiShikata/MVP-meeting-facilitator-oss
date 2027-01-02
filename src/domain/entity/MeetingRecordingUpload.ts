export const RECORDING_PART_SIZE_BYTES = 10 * 1024 * 1024;
export const MAX_RECORDING_PART_COUNT = 1000;
export const MAX_RECORDING_SIZE_BYTES = 10_485_760_000;

export type MeetingRecordingUpload = {
	meetingId: string;
	uploadId: string;
	objectKey: string;
	sizeBytes: number;
	completed: boolean;
};
