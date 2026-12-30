import type { Meeting } from "../entity/Meeting";
import type {
	MeetingRecordRepository,
	MeetingRepository,
	ObjectStorage,
	MinutesDraftGenerator,
	Clock,
} from "./adapter-interface/repository";
import { MeetingResultStatusResolve } from "./MeetingResultStatusResolve";
import { MeetingRecordsDelete } from "./MeetingRecordsDelete";
import { MeetingMinutesSave } from "./MeetingMinutesSave";
export async function MeetingResultReceive(
	deps: {
		meetings: MeetingRepository;
		meetingRecords: MeetingRecordRepository;
		objectStorage: ObjectStorage;
		minutesDraftGenerator: MinutesDraftGenerator;
		clock: Clock;
	},
	input: {
		meeting: Meeting;
		consents: Awaited<
			ReturnType<
				typeof import("./MeetingVoiceConsentParse").MeetingVoiceConsentParse
			>
		>;
		transcript: Meeting["id"] extends string
			? Array<{ spokenAt: string; speaker: string | null; text: string }>
			: never;
		exitCode: number;
		admitted: boolean;
		recordingReceived: boolean;
		durationSeconds: number | null;
	},
) {
	const requests = input.consents.map((item) => ({
		...item.request,
		meetingId: input.meeting.id,
	}));
	const answers = input.consents.flatMap((item) =>
		item.answer ? [{ ...item.answer, requestId: item.request.id }] : [],
	);
	const recordingConsent = input.consents.find(
		(item) => item.target === "recordingAndTranscription",
	)?.answer?.judgement;
	const transcriptConsent = input.consents.find(
		(item) => item.target === "transcription",
	)?.answer?.judgement;
	const recordingPermitted = recordingConsent === "granted";
	const transcriptPermitted =
		recordingPermitted || transcriptConsent === "granted";
	if (!transcriptPermitted) input.transcript = [];
	if (!recordingPermitted) {
		const upload = await deps.meetingRecords.findRecordingUpload(
			input.meeting.id,
		);
		if (upload) {
			await deps.objectStorage.abortMultipartUpload(
				upload.objectKey,
				upload.uploadId,
			);
			await deps.meetingRecords.deleteRecordingUpload(input.meeting.id);
			await deps.objectStorage.delete(upload.objectKey);
		}
		const existing = await deps.meetingRecords.findRecording(input.meeting.id);
		if (existing) {
			await deps.objectStorage.delete(existing.objectKey);
			if (existing.thumbnailKey)
				await deps.objectStorage.delete(existing.thumbnailKey);
			await deps.meetingRecords.deleteRecording(input.meeting.id);
		}
	}
	if (recordingConsent === "refused" && transcriptConsent !== "granted")
		input.transcript = [];
	await deps.meetingRecords.saveConsents(input.meeting.id, requests, answers);
	const transcript = input.transcript.map((line, index) => ({
		...line,
		meetingId: input.meeting.id,
		sequence: index + 1,
	}));
	await deps.meetingRecords.replaceTranscript(input.meeting.id, transcript);
	const recording = await deps.meetingRecords.findRecording(input.meeting.id);
	const status = MeetingResultStatusResolve({
		exitCode: input.exitCode,
		admitted: input.admitted,
		consents: input.consents.map((item) => ({
			target: item.target,
			judgement: item.answer?.judgement ?? "unknown",
		})),
		transcriptReceived: transcript.length > 0,
		recordingReceived: input.recordingReceived || recording !== null,
	});
	let statusSave: "saved" | "leftUnchanged";
	if (deps.meetings.saveLiveStatus) {
		statusSave = await deps.meetings.saveLiveStatus(input.meeting.id, status);
	} else {
		await deps.meetings.save({ ...input.meeting, status });
		statusSave = "saved";
	}
	const currentMeeting = deps.meetings.findById
		? await deps.meetings.findById(input.meeting.id)
		: input.meeting;
	const effectiveStatus = currentMeeting?.status ?? input.meeting.status;
	if (
		statusSave === "leftUnchanged" &&
		(effectiveStatus === "refused" || effectiveStatus === "stoppedAndDeleted")
	) {
		if (effectiveStatus === "stoppedAndDeleted")
			await deps.meetingRecords.saveStopRequest(input.meeting.id, {
				meetingId: input.meeting.id,
				requestedAt: deps.clock.nowIso(),
			});
		await MeetingRecordsDelete(deps, input.meeting.id);
		return { status: effectiveStatus, minutesDraft: "skipped" as const };
	}
	if (status === "stoppedAndDeleted") {
		await deps.meetingRecords.saveStopRequest(input.meeting.id, {
			meetingId: input.meeting.id,
			requestedAt: deps.clock.nowIso(),
		});
		await MeetingRecordsDelete(deps, input.meeting.id);
		return { status: effectiveStatus, minutesDraft: "skipped" as const };
	}
	if (!status.startsWith("completed"))
		return { status: effectiveStatus, minutesDraft: "skipped" as const };
	const existing = await deps.meetingRecords.listMinutesRevisions(
		input.meeting.id,
	);
	if (existing.length)
		return { status: effectiveStatus, minutesDraft: "skipped" as const };
	try {
		const content = await deps.minutesDraftGenerator.generate({
			meetingTitle: input.meeting.title,
			lines: transcript,
		});
		await MeetingMinutesSave(deps, {
			meetingId: input.meeting.id,
			content,
			state: "draft",
			userId: null,
		});
		return { status: effectiveStatus, minutesDraft: "created" as const };
	} catch (error) {
		console.error("Meeting minutes draft generation failed", {
			meetingId: input.meeting.id,
			error,
		});
		return { status: effectiveStatus, minutesDraft: "failed" as const };
	}
}
