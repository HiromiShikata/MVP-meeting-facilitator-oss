import { describe, expect, it, vi } from "vitest";

const meeting = (status: string, startsAt: string, endsAt: string) => ({
	id: "meeting-1",
	tenantId: "tenant-a",
	organizationId: "org-a",
	calendarEventId: "event-1",
	title: "Meeting",
	startsAt,
	endsAt,
	meetUrl: "https://meet.google.com/abc-defg-hij",
	status,
	facilitatorId: "facilitator-a",
});

describe("MeetingRecordsWithBotDelete", () => {
	it("marks deleted before deleting records and stops a running bot", async () => {
		const { MeetingRecordsWithBotDelete } = await import(
			"./MeetingRecordsWithBotDelete"
		);
		const order: string[] = [];
		const useCase = new MeetingRecordsWithBotDelete({
			meetings: {
				markStoppedAndDeleted: vi.fn(async () => {
					order.push("mark");
					return "marked";
				}),
			},
			meetingRecords: {
				findRecording: vi.fn().mockResolvedValue(null),
				findRecordingUpload: vi.fn().mockResolvedValue(null),
				deleteRecordingUpload: vi.fn(),
				deleteTranscriptAndMinutes: vi.fn(async () => {
					order.push("records");
				}),
			},
			objectStorage: { delete: vi.fn() },
			bots: {
				stop: vi.fn(async () => {
					order.push("stop");
				}),
			},
		});
		await useCase.run(
			meeting(
				"recordingAndTranscribing",
				"2026-12-28T11:00:00Z",
				"2026-12-28T13:00:00Z",
			),
			new Date("2026-12-28T12:00:00Z"),
		);
		expect(order).toEqual(["mark", "records", "stop"]);
	});

	it("does not stop a future scheduled meeting before its launch window", async () => {
		const { MeetingRecordsWithBotDelete } = await import(
			"./MeetingRecordsWithBotDelete"
		);
		const markStoppedAndDeleted = vi.fn();
		const stop = vi.fn();
		const useCase = new MeetingRecordsWithBotDelete({
			meetings: { markStoppedAndDeleted },
			meetingRecords: {
				findRecording: vi.fn().mockResolvedValue(null),
				findRecordingUpload: vi.fn().mockResolvedValue(null),
				deleteRecordingUpload: vi.fn(),
				deleteTranscriptAndMinutes: vi.fn(),
			},
			objectStorage: { delete: vi.fn() },
			bots: { stop },
		});
		await useCase.run(
			meeting("scheduled", "2026-12-28T12:05:00Z", "2026-12-28T13:00:00Z"),
			new Date("2026-12-28T12:00:00Z"),
		);
		expect(markStoppedAndDeleted).not.toHaveBeenCalled();
		expect(stop).not.toHaveBeenCalled();
	});

	it("repeated deletion asks the bot to stop again", async () => {
		const { MeetingRecordsWithBotDelete } = await import(
			"./MeetingRecordsWithBotDelete"
		);
		const markStoppedAndDeleted = vi.fn(async () => "marked" as const);
		const stop = vi.fn();
		const useCase = new MeetingRecordsWithBotDelete({
			meetings: { markStoppedAndDeleted },
			meetingRecords: {
				findRecording: vi.fn().mockResolvedValue(null),
				findRecordingUpload: vi.fn().mockResolvedValue(null),
				deleteRecordingUpload: vi.fn(),
				deleteTranscriptAndMinutes: vi.fn(),
			},
			objectStorage: { delete: vi.fn() },
			bots: { stop },
		});
		await useCase.run(
			meeting("scheduled", "2026-12-28T11:00:00Z", "2026-12-28T13:00:00Z"),
			new Date("2026-12-28T12:00:00Z"),
		);
		await useCase.run(
			meeting("scheduled", "2026-12-28T11:00:00Z", "2026-12-28T13:00:00Z"),
			new Date("2026-12-28T12:00:00Z"),
		);
		expect(stop).toHaveBeenCalledTimes(2);
	});
});
