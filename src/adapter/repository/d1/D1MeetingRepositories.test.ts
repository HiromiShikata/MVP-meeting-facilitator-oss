import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { D1MeetingFacilitatorRepository } from "./D1MeetingFacilitatorRepository";
import { D1MeetingRecordRepository } from "./D1MeetingRecordRepository";
import { D1MeetingRepository } from "./D1MeetingRepository";
import type {
	D1RepositoryDatabase,
	D1RepositoryStatement,
} from "./D1RepositoryDatabase";

class SqliteD1Database implements D1RepositoryDatabase {
	constructor(private readonly database: DatabaseSync) {}
	prepare(query: string): D1RepositoryStatement {
		const statement = this.database.prepare(query);
		let values: unknown[] = [];
		const bound: D1RepositoryStatement = {
			bind: (...parameters: unknown[]) => {
				values = parameters;
				return bound;
			},
			all: async <T = Record<string, unknown>>() => ({
				results: statement.all(...values) as T[],
			}),
			first: async <T = Record<string, unknown>>() =>
				(statement.get(...values) as T | undefined) ?? null,
			run: async () => {
				const result = statement.run(...values);
				return { success: true, meta: { changes: Number(result.changes) } };
			},
		};
		return bound;
	}
}

function createDatabase() {
	const database = new DatabaseSync(":memory:");
	for (const migration of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((file) => file.endsWith(".sql"))
		.sort())
		database.exec(
			readFileSync(resolve(process.cwd(), "migrations", migration), "utf8"),
		);
	return { database, repositoryDatabase: new SqliteD1Database(database) };
}

describe("meeting D1 repositories on fresh migrations", () => {
	it("persists a meeting, facilitator, consents, recording, transcript and minutes", async () => {
		const { database, repositoryDatabase } = createDatabase();
		try {
			const meetings = new D1MeetingRepository(repositoryDatabase);
			const facilitators = new D1MeetingFacilitatorRepository(
				repositoryDatabase,
			);
			const records = new D1MeetingRecordRepository(repositoryDatabase);
			const meeting = {
				id: "meeting-a6",
				tenantId: "tenant-kakuu",
				organizationId: "organization-root",
				calendarEventId: "examplecalendarevent000001",
				title: "社内の試験の会議",
				startsAt: "2026-12-25T20:49:50Z",
				endsAt: "2026-12-25T20:54:50Z",
				meetUrl: "https://meet.google.com/abc-wxyz-def",
				status: "completedRecordingAndTranscript" as const,
				facilitatorId: "facilitator",
			};
			await meetings.save(meeting);
			await facilitators.save({
				id: "facilitator",
				tenantId: meeting.tenantId,
				name: "白石美咲",
				purpose: "進行",
				inviteEmail: "sales@facilitator.kakuu.example",
				voice: "marin",
				isDefault: true,
				iconKey: null,
				cameraImageKey: null,
				lines: [],
				facilitation: {
					opening: "",
					agendaHandOff: "",
					timeKeeping: "",
					closing: "",
					free: "",
				},
				joinCondition: "always",
				joinTiming: "atStart",
				consentCriterion: "oneExternalParticipant",
			});
			await records.saveConsents(
				meeting.id,
				[
					{
						id: "request",
						meetingId: meeting.id,
						target: "recordingAndTranscription",
						text: "質問",
						askedAt: "2026-12-25T20:50:56.736Z",
					},
				],
				[
					{
						id: "answer",
						requestId: "request",
						text: "はい",
						judgement: "granted",
						speakerName: "Misaki Shiraishi",
						answeredAt: "2026-12-25T20:51:20Z",
					},
				],
			);
			await repositoryDatabase
				.prepare("INSERT INTO meeting_recordings VALUES (?,?,?,?,?)")
				.bind(meeting.id, "recordings/a6.mp4", "recordings/a6.jpg", 300, 200000)
				.run();
			await records.replaceTranscript(meeting.id, [
				{
					meetingId: meeting.id,
					sequence: 1,
					spokenAt: "2026-12-25T20:51:18Z",
					speaker: "Misaki Shiraishi",
					text: "はい、大丈夫です",
				},
			]);
			await records.addMinutesRevision({
				id: "minutes-1",
				meetingId: meeting.id,
				version: 1,
				state: "draft",
				content: {
					summary: ["確認"],
					decisions: [],
					openItems: [],
					nextActions: [],
				},
				createdAt: "2026-12-25T21:00:00Z",
				createdByUserId: null,
			});
			expect(await meetings.findById(meeting.id)).toEqual(meeting);
			expect((await facilitators.findById("facilitator"))?.name).toBe(
				"白石美咲",
			);
			expect((await records.listTranscript(meeting.id))[0]?.text).toBe(
				"はい、大丈夫です",
			);
			expect((await records.listMinutesRevisions(meeting.id))[0]?.version).toBe(
				1,
			);
		} finally {
			database.close();
		}
	});

	it("scopes calendar-event upserts by tenant and replaces consent answers", async () => {
		const { database, repositoryDatabase } = createDatabase();
		try {
			const meetings = new D1MeetingRepository(repositoryDatabase);
			const records = new D1MeetingRecordRepository(repositoryDatabase);
			const meeting = {
				id: "meeting-a",
				tenantId: "tenant-a",
				organizationId: "organization-a",
				calendarEventId: "same-event",
				title: "A",
				startsAt: "2026-12-25T20:00:00Z",
				endsAt: "2026-12-25T21:00:00Z",
				meetUrl: "https://meet.google.com/a",
				status: "scheduled" as const,
				facilitatorId: null,
			};
			await meetings.save(meeting);
			await meetings.save({
				...meeting,
				id: "meeting-b",
				tenantId: "tenant-b",
			});
			expect(
				(await meetings.findByCalendarEventId("tenant-a", "same-event"))?.id,
			).toBe("meeting-a");
			expect(
				(await meetings.findByCalendarEventId("tenant-b", "same-event"))?.id,
			).toBe("meeting-b");
			await records.saveConsents(
				"meeting-a",
				[
					{
						id: "request",
						meetingId: "meeting-a",
						target: "transcription",
						text: "質問",
						askedAt: "2026-12-25T20:01:00Z",
					},
				],
				[
					{
						id: "answer-old",
						requestId: "request",
						text: "古い",
						judgement: "unknown",
						speakerName: null,
						answeredAt: "2026-12-25T20:01:01Z",
					},
				],
			);
			await records.saveConsents(
				"meeting-a",
				[
					{
						id: "request",
						meetingId: "meeting-a",
						target: "transcription",
						text: "質問",
						askedAt: "2026-12-25T20:01:00Z",
					},
				],
				[
					{
						id: "answer-new",
						requestId: "request",
						text: "新しい",
						judgement: "granted",
						speakerName: "白石美咲",
						answeredAt: "2026-12-25T20:01:02Z",
					},
				],
			);
			expect((await records.listConsents("meeting-a"))[0]?.answer.text).toBe(
				"新しい",
			);
		} finally {
			database.close();
		}
	});
});

describe("meeting conditional D1 operations", () => {
	it("executes all conditional recording SQL and preserves the documented fields", async () => {
		const { database, repositoryDatabase } = createDatabase();
		try {
			const meetings = new D1MeetingRepository(repositoryDatabase);
			const records = new D1MeetingRecordRepository(
				repositoryDatabase,
			) as unknown as {
				createRecordingUploadWhileRecording(upload: unknown): Promise<boolean>;
				findRecordingUpload(id: string): Promise<unknown>;
				markRecordingUploadCompleted(
					id: string,
					uploadId: string,
				): Promise<void>;
				deleteRecordingUpload(id: string): Promise<void>;
				saveRecordingFileWhileRecording(recording: unknown): Promise<boolean>;
				saveRecordingThumbnailWhileRecording(
					recording: unknown,
				): Promise<boolean>;
				findRecording(id: string): Promise<unknown>;
				saveRecordingDuration(
					id: string,
					durationSeconds: number,
				): Promise<void>;
			};
			const meeting = (id: string, status: string) => ({
				id,
				tenantId: "tenant-a",
				organizationId: "organization-a",
				calendarEventId: `${id}-event`,
				title: "Meeting",
				startsAt: "2026-12-25T20:00:00Z",
				endsAt: "2026-12-25T21:00:00Z",
				meetUrl: "https://meet.google.com/test",
				status,
				facilitatorId: null,
			});
			await meetings.save(
				meeting("conditional-recording", "recordingAndTranscribing") as never,
			);
			await meetings.save(
				meeting("conditional-transcribing", "transcribing") as never,
			);
			expect(
				await records.createRecordingUploadWhileRecording({
					meetingId: "conditional-recording",
					uploadId: "upload-1",
					objectKey: "meetings/conditional-recording/recording.mp4",
					sizeBytes: 3,
					completed: false,
				}),
			).toBe(true);
			expect(
				await records.createRecordingUploadWhileRecording({
					meetingId: "conditional-recording",
					uploadId: "upload-2",
					objectKey: "meetings/conditional-recording/recording.mp4",
					sizeBytes: 4,
					completed: false,
				}),
			).toBe(true);
			expect(
				await records.findRecordingUpload("conditional-recording"),
			).toMatchObject({ uploadId: "upload-2", sizeBytes: 4 });
			await records.markRecordingUploadCompleted(
				"conditional-recording",
				"upload-2",
			);
			expect(
				await records.findRecordingUpload("conditional-recording"),
			).toMatchObject({ completed: true });
			expect(
				await records.saveRecordingThumbnailWhileRecording({
					meetingId: "conditional-recording",
					objectKey: "given-object.mp4",
					thumbnailKey: "given-thumbnail.jpg",
					durationSeconds: 12,
					sizeBytes: 77,
				}),
			).toBe(true);
			expect(await records.findRecording("conditional-recording")).toEqual({
				meetingId: "conditional-recording",
				objectKey: "given-object.mp4",
				thumbnailKey: "given-thumbnail.jpg",
				durationSeconds: 12,
				sizeBytes: 77,
			});
			expect(
				await records.saveRecordingFileWhileRecording({
					meetingId: "conditional-recording",
					objectKey: "new-object.mp4",
					thumbnailKey: null,
					durationSeconds: null,
					sizeBytes: 88,
				}),
			).toBe(true);
			expect(await records.findRecording("conditional-recording")).toEqual({
				meetingId: "conditional-recording",
				objectKey: "new-object.mp4",
				thumbnailKey: "given-thumbnail.jpg",
				durationSeconds: 12,
				sizeBytes: 88,
			});
			await records.saveRecordingDuration("conditional-recording", 99);
			expect(
				await records.findRecording("conditional-recording"),
			).toMatchObject({ durationSeconds: 99 });
			expect(
				await records.saveRecordingFileWhileRecording({
					meetingId: "conditional-transcribing",
					objectKey: "object.mp4",
					thumbnailKey: null,
					durationSeconds: null,
					sizeBytes: 1,
				}),
			).toBe(false);
			expect(
				await records.saveRecordingThumbnailWhileRecording({
					meetingId: "conditional-transcribing",
					objectKey: "object.mp4",
					thumbnailKey: "thumb.jpg",
					durationSeconds: 1,
					sizeBytes: 1,
				}),
			).toBe(false);
			expect(
				await records.createRecordingUploadWhileRecording({
					meetingId: "conditional-transcribing",
					uploadId: "upload-x",
					objectKey: "object.mp4",
					sizeBytes: 1,
					completed: false,
				}),
			).toBe(false);
			await records.deleteRecordingUpload("conditional-recording");
			expect(
				await records.findRecordingUpload("conditional-recording"),
			).toBeNull();
		} finally {
			database.close();
		}
	});
	it("writes recording uploads and recordings only while the meeting is recording", async () => {
		const { database, repositoryDatabase } = createDatabase();
		try {
			const meetings = new D1MeetingRepository(repositoryDatabase);
			const records = new D1MeetingRecordRepository(
				repositoryDatabase,
			) as unknown as {
				createRecordingUploadWhileRecording(upload: unknown): Promise<boolean>;
				findRecordingUpload(meetingId: string): Promise<unknown>;
				saveRecordingFileWhileRecording(recording: unknown): Promise<boolean>;
			};
			const meeting = {
				id: "conditional-upload",
				tenantId: "tenant-a",
				organizationId: "organization-a",
				calendarEventId: "conditional-event",
				title: "Conditional",
				startsAt: "2026-12-25T20:00:00Z",
				endsAt: "2026-12-25T21:00:00Z",
				meetUrl: "https://meet.google.com/conditional",
				status: "recordingAndTranscribing" as const,
				facilitatorId: null,
			};
			await meetings.save(meeting);
			expect(
				await records.createRecordingUploadWhileRecording({
					meetingId: meeting.id,
					uploadId: "upload-1",
					objectKey: "meetings/conditional-upload/recording.mp4",
					sizeBytes: 3,
					completed: false,
				}),
			).toBe(true);
			expect(await records.findRecordingUpload(meeting.id)).toMatchObject({
				uploadId: "upload-1",
			});
			expect(
				await records.saveRecordingFileWhileRecording({
					meetingId: meeting.id,
					objectKey: "meetings/conditional-upload/recording.mp4",
					thumbnailKey: null,
					durationSeconds: null,
					sizeBytes: 3,
				}),
			).toBe(true);
			await meetings.save({
				...meeting,
				status: "completedRecordingAndTranscript",
			});
			expect(
				await records.saveRecordingFileWhileRecording({
					meetingId: meeting.id,
					objectKey: "meetings/conditional-upload/recording.mp4",
					thumbnailKey: null,
					durationSeconds: null,
					sizeBytes: 4,
				}),
			).toBe(false);
		} finally {
			database.close();
		}
	});

	it("lists only scheduled meetings in the two-minute instant window", async () => {
		const { database, repositoryDatabase } = createDatabase();
		try {
			const meetings = new D1MeetingRepository(
				repositoryDatabase,
			) as D1MeetingRepository & {
				listScheduledForBot(input: {
					startsAtOrBefore: string;
					endsAfter: string;
				}): Promise<unknown[]>;
			};
			const base = {
				tenantId: "tenant-a",
				organizationId: "organization-a",
				title: "Meeting",
				meetUrl: "https://meet.google.com/test",
				facilitatorId: null,
			};
			await meetings.save({
				...base,
				id: "due",
				calendarEventId: "event-due",
				startsAt: "2026-12-28T14:02:00+02:00",
				endsAt: "2026-12-28T15:30:00+02:00",
				status: "scheduled",
			});
			await meetings.save({
				...base,
				id: "late",
				calendarEventId: "event-late",
				startsAt: "2026-12-28T12:03:00Z",
				endsAt: "2026-12-28T13:00:00Z",
				status: "scheduled",
			});
			await meetings.save({
				...base,
				id: "ended",
				calendarEventId: "event-ended",
				startsAt: "2026-12-28T11:00:00Z",
				endsAt: "2026-12-28T12:00:00Z",
				status: "scheduled",
			});
			await meetings.save({
				...base,
				id: "other-status",
				calendarEventId: "event-other",
				startsAt: "2026-12-28T12:00:00Z",
				endsAt: "2026-12-28T13:00:00Z",
				status: "waitingAdmission",
			});
			const rows = await meetings.listScheduledForBot({
				startsAtOrBefore: "2026-12-28T12:02:00Z",
				endsAfter: "2026-12-28T12:00:00Z",
			});
			expect(rows.map((row) => (row as { id: string }).id)).toEqual(["due"]);
		} finally {
			database.close();
		}
	});

	it.each([
		["scheduled", "saved"],
		["notJoining", "saved"],
		["waitingAdmission", "leftUnchanged"],
		["recordingAndTranscribing", "leftUnchanged"],
	] as const)(
		"saveFromInvitation handles an existing %s meeting",
		async (status, expected) => {
			const { database, repositoryDatabase } = createDatabase();
			try {
				const meetings = new D1MeetingRepository(
					repositoryDatabase,
				) as D1MeetingRepository & {
					saveFromInvitation(
						meeting: Parameters<D1MeetingRepository["save"]>[0],
					): Promise<"saved" | "leftUnchanged">;
				};
				const meeting = {
					id: `invitation-${status}`,
					tenantId: "tenant-a",
					organizationId: "organization-a",
					calendarEventId: `event-${status}`,
					title: "Before",
					startsAt: "2026-12-25T20:00:00Z",
					endsAt: "2026-12-25T21:00:00Z",
					meetUrl: "https://meet.google.com/before",
					status,
					facilitatorId: null,
				};
				await meetings.save(meeting);
				const updated = {
					...meeting,
					title: "After",
					status: "scheduled" as const,
				};
				expect(await meetings.saveFromInvitation(updated)).toBe(expected);
				expect((await meetings.findById(meeting.id))?.title).toBe(
					status === "scheduled" || status === "notJoining"
						? "After"
						: "Before",
				);
			} finally {
				database.close();
			}
		},
	);

	it.each([
		["waitingAdmission", "transcribing", "saved"],
		["askingConsent", "transcribing", "saved"],
		["recordingAndTranscribing", "transcribing", "saved"],
		["transcribing", "transcribing", "saved"],
		["refused", "refused", "saved"],
		["stoppedAndDeleted", "stoppedAndDeleted", "saved"],
		["refused", "stoppedAndDeleted", "leftUnchanged"],
		["stoppedAndDeleted", "refused", "leftUnchanged"],
		["completedRecordingAndTranscript", "refused", "leftUnchanged"],
		["scheduled", "refused", "leftUnchanged"],
	] as const)(
		"saveLiveStatus handles %s receiving %s as %s",
		async (currentStatus, requestedStatus, expected) => {
			const { database, repositoryDatabase } = createDatabase();
			try {
				const meetings = new D1MeetingRepository(repositoryDatabase);
				const meeting = {
					id: `live-status-${currentStatus}-${requestedStatus}`,
					tenantId: "tenant-a",
					organizationId: "organization-a",
					calendarEventId: `event-${currentStatus}-${requestedStatus}`,
					title: "Status",
					startsAt: "2026-12-25T20:00:00Z",
					endsAt: "2026-12-25T21:00:00Z",
					meetUrl: "https://meet.google.com/status",
					status: currentStatus,
					facilitatorId: null,
				};
				await meetings.save(meeting);
				expect(await meetings.saveLiveStatus(meeting.id, requestedStatus)).toBe(
					expected,
				);
				expect((await meetings.findById(meeting.id))?.status).toBe(
					expected === "saved" ? requestedStatus : currentStatus,
				);
			} finally {
				database.close();
			}
		},
	);

	it("saveFromInvitation inserts a new meeting", async () => {
		const { database, repositoryDatabase } = createDatabase();
		try {
			const meetings = new D1MeetingRepository(
				repositoryDatabase,
			) as D1MeetingRepository & {
				saveFromInvitation(
					meeting: Parameters<D1MeetingRepository["save"]>[0],
				): Promise<"saved" | "leftUnchanged">;
			};
			const meeting = {
				id: "new-invitation",
				tenantId: "tenant-a",
				organizationId: "organization-a",
				calendarEventId: "new-event",
				title: "New",
				startsAt: "2026-12-25T20:00:00Z",
				endsAt: "2026-12-25T21:00:00Z",
				meetUrl: "https://meet.google.com/new",
				status: "scheduled" as const,
				facilitatorId: null,
			};
			expect(await meetings.saveFromInvitation(meeting)).toBe("saved");
			expect(await meetings.findById(meeting.id)).toEqual(meeting);
		} finally {
			database.close();
		}
	});

	it.each([
		"scheduled",
		"waitingAdmission",
		"askingConsent",
		"recordingAndTranscribing",
		"transcribing",
	] as const)("markFailed conditionally changes %s", async (status) => {
		const { database, repositoryDatabase } = createDatabase();
		try {
			const meetings = new D1MeetingRepository(repositoryDatabase);
			const meeting = {
				id: `failed-${status}`,
				tenantId: "tenant-a",
				organizationId: "organization-a",
				calendarEventId: `failed-event-${status}`,
				title: "Failure",
				startsAt: "2026-12-25T20:00:00Z",
				endsAt: "2026-12-25T21:00:00Z",
				meetUrl: "https://meet.google.com/failure",
				status,
				facilitatorId: null,
			};
			await meetings.save(meeting);
			expect(
				await meetings.markFailed(meeting.id, "includedMeetingMinutesReached"),
			).toBe("marked");
			expect((await meetings.findById(meeting.id))?.status).toBe("failed");
		} finally {
			database.close();
		}
	});

	it("stores the cap reason on the same row as the failed status in one statement", async () => {
		const { database, repositoryDatabase } = createDatabase();
		try {
			const meetings = new D1MeetingRepository(repositoryDatabase);
			const meeting = {
				id: "failed-reason",
				tenantId: "tenant-a",
				organizationId: "organization-a",
				calendarEventId: "failed-reason-event",
				title: "Failure reason",
				startsAt: "2026-12-25T20:00:00Z",
				endsAt: "2026-12-25T20:30:00Z",
				meetUrl: "https://meet.google.com/abc-wxyz-def",
				status: "scheduled" as const,
				facilitatorId: null,
			};
			await meetings.save(meeting);
			expect(await meetings.findBotFailureReason(meeting.id)).toBeNull();
			expect(
				await meetings.markFailed(meeting.id, "includedMeetingMinutesReached"),
			).toBe("marked");
			expect((await meetings.findById(meeting.id))?.status).toBe("failed");
			expect(await meetings.findBotFailureReason(meeting.id)).toBe(
				"includedMeetingMinutesReached",
			);
		} finally {
			database.close();
		}
	});

	it("keeps the cap reason after the contract period renews with remaining minutes", async () => {
		const { database, repositoryDatabase } = createDatabase();
		try {
			const meetings = new D1MeetingRepository(repositoryDatabase);
			const meeting = {
				id: "reason-after-renewal",
				tenantId: "tenant-a",
				organizationId: "organization-a",
				calendarEventId: "reason-after-renewal-event",
				title: "Reason after renewal",
				startsAt: "2026-12-25T20:00:00Z",
				endsAt: "2026-12-25T20:30:00Z",
				meetUrl: "https://meet.google.com/abc-wxyz-def",
				status: "scheduled" as const,
				facilitatorId: null,
			};
			database
				.prepare(
					"INSERT INTO tenant_contracts (tenant_id, plan_id, status, current_period_start_iso, current_period_end_iso) VALUES (?, ?, ?, ?, ?)",
				)
				.run(
					"tenant-a",
					"plan-paid",
					"active",
					"2026-12-01T00:00:00.000Z",
					"2027-01-01T00:00:00.000Z",
				);
			database
				.prepare(
					"INSERT INTO tenant_usages (tenant_id, period_start_iso, meeting_id, used_minutes) VALUES (?, ?, ?, ?)",
				)
				.run("tenant-a", "2026-12-01T00:00:00.000Z", "earlier-meeting", 1800);
			await meetings.save(meeting);
			expect(
				await meetings.markFailed(meeting.id, "includedMeetingMinutesReached"),
			).toBe("marked");

			database
				.prepare(
					"UPDATE tenant_contracts SET current_period_start_iso = ?, current_period_end_iso = ? WHERE tenant_id = ?",
				)
				.run(
					"2027-01-01T00:00:00.000Z",
					"2027-02-01T00:00:00.000Z",
					"tenant-a",
				);
			database
				.prepare(
					"INSERT INTO tenant_usages (tenant_id, period_start_iso, meeting_id, used_minutes) VALUES (?, ?, ?, ?)",
				)
				.run("tenant-a", "2027-01-01T00:00:00.000Z", "new-period-meeting", 0);

			expect(await meetings.findBotFailureReason(meeting.id)).toBe(
				"includedMeetingMinutesReached",
			);
		} finally {
			database.close();
		}
	});

	it("keeps the reason null when the meeting already has a final result", async () => {
		const { database, repositoryDatabase } = createDatabase();
		try {
			const meetings = new D1MeetingRepository(repositoryDatabase);
			const meeting = {
				id: "failed-reason-final",
				tenantId: "tenant-a",
				organizationId: "organization-a",
				calendarEventId: "failed-reason-final-event",
				title: "Final result",
				startsAt: "2026-12-25T20:00:00Z",
				endsAt: "2026-12-25T20:30:00Z",
				meetUrl: "https://meet.google.com/abc-wxyz-def",
				status: "notAdmitted" as const,
				facilitatorId: null,
			};
			await meetings.save(meeting);
			expect(
				await meetings.markFailed(meeting.id, "includedMeetingMinutesReached"),
			).toBe("leftUnchanged");
			expect(await meetings.findBotFailureReason(meeting.id)).toBeNull();
		} finally {
			database.close();
		}
	});

	it("does not overwrite a final result with failure in SQLite", async () => {
		const { database, repositoryDatabase } = createDatabase();
		try {
			const meetings = new D1MeetingRepository(repositoryDatabase);
			const meeting = {
				id: "final-result",
				tenantId: "tenant-a",
				organizationId: "organization-a",
				calendarEventId: "final-event",
				title: "Final",
				startsAt: "2026-12-25T20:00:00Z",
				endsAt: "2026-12-25T21:00:00Z",
				meetUrl: "https://meet.google.com/final",
				status: "notAdmitted" as const,
				facilitatorId: null,
			};
			await meetings.save(meeting);
			expect(
				await meetings.markFailed(meeting.id, "includedMeetingMinutesReached"),
			).toBe("leftUnchanged");
			expect((await meetings.findById(meeting.id))?.status).toBe("notAdmitted");
		} finally {
			database.close();
		}
	});

	it.each([
		"failed",
		"notJoining",
		"completedRecordingAndTranscript",
		"completedTranscriptOnly",
		"refused",
		"consentUnconfirmed",
		"stoppedAndDeleted",
		"notHeld",
	] as const)(
		"leaves every terminal status %s unchanged for failure and deletion",
		async (status) => {
			const { database, repositoryDatabase } = createDatabase();
			try {
				const meetings = new D1MeetingRepository(repositoryDatabase);
				const meeting = {
					id: `terminal-${status}`,
					tenantId: "tenant-a",
					organizationId: "organization-a",
					calendarEventId: `terminal-event-${status}`,
					title: "Terminal",
					startsAt: "2026-12-25T20:00:00Z",
					endsAt: "2026-12-25T21:00:00Z",
					meetUrl: "https://meet.google.com/terminal",
					status: status as never,
					facilitatorId: null,
				};
				await meetings.save(meeting);
				expect(
					await meetings.markFailed(
						meeting.id,
						"includedMeetingMinutesReached",
					),
				).toBe("leftUnchanged");
				expect(await meetings.markStoppedAndDeleted(meeting.id)).toBe(
					"leftUnchanged",
				);
				expect((await meetings.findById(meeting.id))?.status).toBe(status);
			} finally {
				database.close();
			}
		},
	);
});

describe("meeting camera image unavailable reason", () => {
	it("stores the reason of a meeting and reads it back, and leaves other meetings without one", async () => {
		const { database, repositoryDatabase } = createDatabase();
		try {
			const meetings = new D1MeetingRepository(repositoryDatabase);
			const meeting = {
				id: "meeting-camera",
				tenantId: "tenant-kakuu",
				organizationId: "organization-root",
				calendarEventId: "event-camera",
				title: "Weekly sync",
				startsAt: "2026-12-25T10:00:00Z",
				endsAt: "2026-12-25T11:00:00Z",
				meetUrl: "https://meet.google.com/abc-wxyz-def",
				status: "scheduled",
				facilitatorId: "facilitator",
			} as const;
			await meetings.save(meeting);
			await meetings.save({
				...meeting,
				id: "meeting-other",
				calendarEventId: "event-other",
			});
			expect(
				await meetings.findCameraImageUnavailableReason("meeting-camera"),
			).toBeNull();
			expect(
				await meetings.saveCameraImageUnavailableReason(
					"meeting-camera",
					"fetchFailed",
				),
			).toBe("saved");
			expect(
				await meetings.findCameraImageUnavailableReason("meeting-camera"),
			).toBe("fetchFailed");
			expect(
				await meetings.findCameraImageUnavailableReason("meeting-other"),
			).toBeNull();
			expect(
				await meetings.saveCameraImageUnavailableReason(
					"meeting-missing",
					"fetchFailed",
				),
			).toBe("notFound");
		} finally {
			database.close();
		}
	});
});
