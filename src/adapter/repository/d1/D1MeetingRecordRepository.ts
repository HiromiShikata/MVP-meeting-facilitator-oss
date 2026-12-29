import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";
import type { MeetingRecordRepository } from "../../../domain/usecase/adapter-interface/repository";
import type { MeetingConsentRequest } from "../../../domain/entity/MeetingConsentRequest";
import type { MeetingConsentAnswer } from "../../../domain/entity/MeetingConsentAnswer";
import type { MeetingStopRequest } from "../../../domain/entity/MeetingStopRequest";
import type { MeetingRecording } from "../../../domain/entity/MeetingRecording";
import type { MeetingRecordingUpload } from "../../../domain/entity/MeetingRecordingUpload";
import type { MeetingTranscriptLine } from "../../../domain/entity/MeetingTranscriptLine";
import type { MeetingMinutesRevision } from "../../../domain/entity/MeetingMinutesRevision";
export class D1MeetingRecordRepository implements MeetingRecordRepository {
	constructor(private readonly db: D1RepositoryDatabase) {}
	async saveConsents(
		id: string,
		requests: MeetingConsentRequest[],
		answers: MeetingConsentAnswer[],
	) {
		await this.db
			.prepare(
				"DELETE FROM meeting_consent_answers WHERE request_id IN (SELECT id FROM meeting_consent_requests WHERE meeting_id = ?)",
			)
			.bind(id)
			.run();
		await this.db
			.prepare("DELETE FROM meeting_consent_requests WHERE meeting_id = ?")
			.bind(id)
			.run();
		for (const r of requests) {
			await this.db
				.prepare("INSERT INTO meeting_consent_requests VALUES (?,?,?,?,?)")
				.bind(r.id, id, r.target, r.text, r.askedAt)
				.run();
			const a = answers.find((x) => x.requestId === r.id);
			if (a)
				await this.db
					.prepare("INSERT INTO meeting_consent_answers VALUES (?,?,?,?,?,?)")
					.bind(
						a.id,
						a.requestId,
						a.text,
						a.judgement,
						a.speakerName,
						a.answeredAt,
					)
					.run();
		}
	}
	async listConsents(id: string) {
		const rs = (
			await this.db
				.prepare("SELECT * FROM meeting_consent_requests WHERE meeting_id = ?")
				.bind(id)
				.all()
		).results as Record<string, unknown>[];
		const out = [];
		for (const r of rs) {
			const a = await this.db
				.prepare("SELECT * FROM meeting_consent_answers WHERE request_id = ?")
				.bind(r.id)
				.first<Record<string, unknown>>();
			out.push({
				request: {
					id: String(r.id),
					meetingId: id,
					target: r.target as MeetingConsentRequest["target"],
					text: String(r.text),
					askedAt: String(r.asked_at),
				},
				answer: a
					? {
							id: String(a.id),
							requestId: String(a.request_id),
							text: a.text as string | null,
							judgement: a.judgement as MeetingConsentAnswer["judgement"],
							speakerName: a.speaker_name as string | null,
							answeredAt: String(a.answered_at),
						}
					: null,
			});
		}
		return out;
	}
	async saveStopRequest(id: string, r: MeetingStopRequest) {
		await this.db
			.prepare("INSERT OR REPLACE INTO meeting_stop_requests VALUES (?,?)")
			.bind(id, r.requestedAt)
			.run();
	}
	async findStopRequest(id: string) {
		const r = await this.db
			.prepare("SELECT * FROM meeting_stop_requests WHERE meeting_id = ?")
			.bind(id)
			.first<Record<string, unknown>>();
		return r ? { meetingId: id, requestedAt: String(r.requested_at) } : null;
	}
	async saveRecordingDuration(meetingId: string, durationSeconds: number) {
		await this.db
			.prepare(
				"UPDATE meeting_recordings SET duration_seconds = ? WHERE meeting_id = ?",
			)
			.bind(durationSeconds, meetingId)
			.run();
	}
	async createRecordingUploadWhileRecording(upload: MeetingRecordingUpload) {
		const result = (await this.db
			.prepare(
				"INSERT INTO meeting_recording_uploads (meeting_id, upload_id, object_key, size_bytes, completed) SELECT ?, ?, ?, ?, 0 WHERE EXISTS (SELECT 1 FROM meetings WHERE id = ? AND status = 'recordingAndTranscribing') ON CONFLICT(meeting_id) DO UPDATE SET upload_id = excluded.upload_id, object_key = excluded.object_key, size_bytes = excluded.size_bytes, completed = 0 WHERE EXISTS (SELECT 1 FROM meetings WHERE id = ? AND status = 'recordingAndTranscribing')",
			)
			.bind(
				upload.meetingId,
				upload.uploadId,
				upload.objectKey,
				upload.sizeBytes,
				upload.meetingId,
				upload.meetingId,
			)
			.run()) as { meta?: { changes?: number } };
		return Number(result.meta?.changes ?? 0) > 0;
	}
	async findRecordingUpload(id: string) {
		const r = await this.db
			.prepare("SELECT * FROM meeting_recording_uploads WHERE meeting_id = ?")
			.bind(id)
			.first<Record<string, unknown>>();
		return r
			? {
					meetingId: id,
					uploadId: String(r.upload_id),
					objectKey: String(r.object_key),
					sizeBytes: Number(r.size_bytes),
					completed: Boolean(r.completed),
				}
			: null;
	}
	async markRecordingUploadCompleted(meetingId: string, uploadId: string) {
		await this.db
			.prepare(
				"UPDATE meeting_recording_uploads SET completed = 1 WHERE meeting_id = ? AND upload_id = ?",
			)
			.bind(meetingId, uploadId)
			.run();
	}
	async deleteRecordingUpload(id: string) {
		await this.db
			.prepare("DELETE FROM meeting_recording_uploads WHERE meeting_id = ?")
			.bind(id)
			.run();
	}
	async saveRecordingFileWhileRecording(r: MeetingRecording) {
		const result = (await this.db
			.prepare(
				"INSERT INTO meeting_recordings (meeting_id, object_key, thumbnail_key, duration_seconds, size_bytes) SELECT ?, ?, (SELECT thumbnail_key FROM meeting_recordings WHERE meeting_id = ?), (SELECT duration_seconds FROM meeting_recordings WHERE meeting_id = ?), ? WHERE EXISTS (SELECT 1 FROM meetings WHERE id = ? AND status = 'recordingAndTranscribing') ON CONFLICT(meeting_id) DO UPDATE SET object_key = excluded.object_key, size_bytes = excluded.size_bytes WHERE EXISTS (SELECT 1 FROM meetings WHERE id = ? AND status = 'recordingAndTranscribing')",
			)
			.bind(
				r.meetingId,
				r.objectKey,
				r.meetingId,
				r.meetingId,
				r.sizeBytes,
				r.meetingId,
				r.meetingId,
			)
			.run()) as { meta?: { changes?: number } };
		return Number(result.meta?.changes ?? 0) > 0;
	}
	async saveRecordingThumbnailWhileRecording(r: MeetingRecording) {
		const result = (await this.db
			.prepare(
				"INSERT INTO meeting_recordings (meeting_id, object_key, thumbnail_key, duration_seconds, size_bytes) SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM meetings WHERE id = ? AND status = 'recordingAndTranscribing') ON CONFLICT(meeting_id) DO UPDATE SET thumbnail_key = excluded.thumbnail_key WHERE EXISTS (SELECT 1 FROM meetings WHERE id = ? AND status = 'recordingAndTranscribing')",
			)
			.bind(
				r.meetingId,
				r.objectKey,
				r.thumbnailKey,
				r.durationSeconds,
				r.sizeBytes,
				r.meetingId,
				r.meetingId,
			)
			.run()) as { meta?: { changes?: number } };
		return Number(result.meta?.changes ?? 0) > 0;
	}
	async findRecording(id: string) {
		const r = await this.db
			.prepare("SELECT * FROM meeting_recordings WHERE meeting_id = ?")
			.bind(id)
			.first<Record<string, unknown>>();
		return r
			? {
					meetingId: id,
					objectKey: String(r.object_key),
					thumbnailKey: r.thumbnail_key as string | null,
					durationSeconds: r.duration_seconds as number | null,
					sizeBytes: Number(r.size_bytes),
				}
			: null;
	}
	async deleteRecording(id: string) {
		await this.db
			.prepare("DELETE FROM meeting_recordings WHERE meeting_id = ?")
			.bind(id)
			.run();
	}
	async replaceTranscript(id: string, l: MeetingTranscriptLine[]) {
		await this.db
			.prepare("DELETE FROM meeting_transcript_lines WHERE meeting_id = ?")
			.bind(id)
			.run();
		for (const x of l)
			await this.db
				.prepare("INSERT INTO meeting_transcript_lines VALUES (?,?,?,?,?)")
				.bind(id, x.sequence, x.spokenAt, x.speaker, x.text)
				.run();
	}
	async listTranscript(id: string) {
		return (
			await this.db
				.prepare(
					"SELECT meeting_id as meetingId,sequence,spoken_at as spokenAt,speaker,text FROM meeting_transcript_lines WHERE meeting_id = ? ORDER BY sequence",
				)
				.bind(id)
				.all()
		).results as MeetingTranscriptLine[];
	}
	async addMinutesRevision(r: MeetingMinutesRevision) {
		await this.db
			.prepare("INSERT INTO meeting_minutes_revisions VALUES (?,?,?,?,?,?,?)")
			.bind(
				r.id,
				r.meetingId,
				r.version,
				r.state,
				JSON.stringify(r.content),
				r.createdAt,
				r.createdByUserId,
			)
			.run();
	}
	async listMinutesRevisions(id: string) {
		return (
			await this.db
				.prepare(
					"SELECT * FROM meeting_minutes_revisions WHERE meeting_id = ? ORDER BY version",
				)
				.bind(id)
				.all()
		).results.map((r) => ({
			id: String(r.id),
			meetingId: id,
			version: Number(r.version),
			state: r.state as MeetingMinutesRevision["state"],
			content: JSON.parse(String(r.content_json)),
			createdAt: String(r.created_at),
			createdByUserId: r.created_by_user_id as string | null,
		}));
	}
	async deleteTranscriptAndMinutes(id: string) {
		await this.db
			.prepare("DELETE FROM meeting_transcript_lines WHERE meeting_id = ?")
			.bind(id)
			.run();
		await this.db
			.prepare("DELETE FROM meeting_minutes_revisions WHERE meeting_id = ?")
			.bind(id)
			.run();
	}
}
