import { describe, expect, it, vi } from "vitest";

const retentionRun = vi.hoisted(() =>
	vi.fn().mockResolvedValue({ deletedMeetingIds: [] }),
);
const dueRun = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const syncRun = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("./src/domain/usecase/MeetingRetentionPurge", () => ({
	MeetingRetentionPurge: class {
		run = retentionRun;
	},
}));
vi.mock("./src/domain/usecase/MeetingBotDueLaunch", () => ({
	MeetingBotDueLaunch: class {
		run = dueRun;
	},
}));
vi.mock("./src/adapter/endpoint/scheduled/CalendarInvitationSyncRun", () => ({
	CalendarInvitationSyncRun: syncRun,
}));

import handler from "./worker";

const environment = {
	DB: {},
	RECORDINGS: {},
	ASSETS: { fetch: vi.fn() },
} as never;

describe("scheduled worker", () => {
	it("exports a scheduled Worker handler", () => {
		expect(typeof (handler as { scheduled?: unknown }).scheduled).toBe(
			"function",
		);
	});

	it("runs retention only for the existing 03:00 cron", async () => {
		retentionRun.mockClear();
		dueRun.mockClear();
		await handler.scheduled(
			{ cron: "0 3 * * *", scheduledTime: Date.parse("2026-12-28T03:00:00Z") },
			environment,
		);
		expect(retentionRun).toHaveBeenCalledOnce();
		expect(dueRun).not.toHaveBeenCalled();
	});

	it("runs the due launch list once for the per-minute cron", async () => {
		retentionRun.mockClear();
		dueRun.mockClear();
		syncRun.mockClear().mockResolvedValue(undefined);
		const scheduledTime = Date.parse("2026-12-28T12:00:00Z");
		await handler.scheduled({ cron: "* * * * *", scheduledTime }, environment);
		expect(retentionRun).not.toHaveBeenCalled();
		expect(dueRun).toHaveBeenCalledOnce();
		expect(dueRun).toHaveBeenCalledWith(new Date(scheduledTime));
		expect(syncRun).toHaveBeenCalledWith(
			expect.objectContaining({
				env: environment,
				invitations: expect.objectContaining({
					receive: expect.any(Function),
					cancelByCalendarEventId: expect.any(Function),
				}),
			}),
		);
	});

	it("runs sync before launch even when sync fails and aggregates both failures", async () => {
		const order: string[] = [];
		syncRun.mockImplementationOnce(async () => {
			order.push("sync");
			throw new Error("sync failed");
		});
		dueRun.mockImplementationOnce(async () => {
			order.push("launch");
			throw new Error("launch failed");
		});
		const failure = await handler
			.scheduled(
				{
					cron: "* * * * *",
					scheduledTime: Date.parse("2026-12-28T12:00:00Z"),
				},
				environment,
			)
			.catch((error: unknown) => error as AggregateError);
		expect(order).toEqual(["sync", "launch"]);
		expect(failure).toBeInstanceOf(AggregateError);
		expect(failure.errors).toHaveLength(2);
	});

	it("ignores unknown cron expressions", async () => {
		retentionRun.mockClear();
		dueRun.mockClear();
		await handler.scheduled(
			{ cron: "5 * * * *", scheduledTime: Date.now() },
			environment,
		);
		expect(retentionRun).not.toHaveBeenCalled();
		expect(dueRun).not.toHaveBeenCalled();
	});
});
