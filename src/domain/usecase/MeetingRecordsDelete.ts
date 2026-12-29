import type {
	MeetingRecordRepository,
	ObjectStorage,
} from "./adapter-interface/repository";
export async function MeetingRecordsDelete(
	deps: {
		meetingRecords: MeetingRecordRepository;
		objectStorage: ObjectStorage;
	},
	meetingId: string,
) {
	const upload = await deps.meetingRecords.findRecordingUpload(meetingId);
	if (upload) {
		await deps.objectStorage.abortMultipartUpload(
			upload.objectKey,
			upload.uploadId,
		);
		await deps.meetingRecords.deleteRecordingUpload(meetingId);
		await deps.objectStorage.delete(upload.objectKey);
	}
	const recording = await deps.meetingRecords.findRecording(meetingId);
	if (recording) {
		await deps.objectStorage.delete(recording.objectKey);
		if (recording.thumbnailKey)
			await deps.objectStorage.delete(recording.thumbnailKey);
		await deps.meetingRecords.deleteRecording(meetingId);
	}
	await deps.meetingRecords.deleteTranscriptAndMinutes(meetingId);
}
