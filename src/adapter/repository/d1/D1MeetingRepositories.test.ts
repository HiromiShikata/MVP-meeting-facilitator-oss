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
			await records.saveRecording({
				meetingId: meeting.id,
				objectKey: "recordings/a6.mp4",
				thumbnailKey: "recordings/a6.jpg",
				durationSeconds: 300,
				sizeBytes: 200000,
			});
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
			expect(await meetings.markFailed(meeting.id)).toBe("marked");
			expect((await meetings.findById(meeting.id))?.status).toBe("failed");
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
			expect(await meetings.markFailed(meeting.id)).toBe("leftUnchanged");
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
				expect(await meetings.markFailed(meeting.id)).toBe("leftUnchanged");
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
