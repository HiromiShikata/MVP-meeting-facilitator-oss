import { describe, expect, it, vi } from "vitest";
import { MeetingBotDueLaunch } from "./MeetingBotDueLaunch";
import type { Meeting } from "../entity/Meeting";
import type { Tenant } from "../entity/Tenant";

const meeting = (id: string, tenantId: string): Meeting => ({
	id,
	tenantId,
	organizationId: "org",
	calendarEventId: id,
	title: id,
	startsAt: "2026-12-28T12:01:00Z",
	endsAt: "2026-12-28T14:00:00+01:00",
	meetUrl: "https://meet.google.com/test",
	status: "scheduled",
	facilitatorId: null,
});

describe("MeetingBotDueLaunch", () => {
	it("launches eligible meetings for active tenants using an instant window", async () => {
		const meetings = {
			listScheduledForBot: vi
				.fn()
				.mockResolvedValue([
					meeting("a", "active"),
					meeting("b", "stopped"),
					meeting("c", "unknown"),
				]),
		};
		const tenants = {
			list: vi
				.fn()
				.mockResolvedValue([
					{ id: "active", status: "active" } as Tenant,
					{ id: "stopped", status: "stopped" } as Tenant,
				]),
		};
		const start = vi.fn().mockResolvedValue(undefined);
		await new MeetingBotDueLaunch({ meetings, tenants, bots: { start } }).run(
			new Date("2026-12-28T12:00:00Z"),
		);
		expect(meetings.listScheduledForBot).toHaveBeenCalledWith({
			startsAtOrBefore: "2026-12-28T12:02:00.000Z",
			endsAfter: "2026-12-28T12:00:00.000Z",
		});
		expect(start).toHaveBeenCalledWith({
			meetingId: "a",
			endsAt: meeting("a", "active").endsAt,
		});
		expect(start).toHaveBeenCalledTimes(1);
	});

	it("attempts every meeting and aggregates all failures without saving", async () => {
		const rows = [meeting("a", "t"), meeting("b", "t")];
		const save = vi.fn();
		const start = vi
			.fn()
			.mockRejectedValueOnce(new Error("a"))
			.mockRejectedValueOnce(new Error("b"));
		const result = new MeetingBotDueLaunch({
			meetings: { listScheduledForBot: vi.fn().mockResolvedValue(rows) },
			tenants: {
				list: vi.fn().mockResolvedValue([{ id: "t", status: "active" }]),
			},
			bots: { start },
		});
		const failure = await result
			.run(new Date("2026-12-28T12:00:00Z"))
			.catch((error: unknown) => error);
		expect(failure).toBeInstanceOf(AggregateError);
		expect((failure as AggregateError).errors).toHaveLength(2);
		expect(start).toHaveBeenCalledTimes(2);
		expect(save).not.toHaveBeenCalled();
	});
});
