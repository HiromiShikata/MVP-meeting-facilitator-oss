import { describe, expect, it, vi } from "vitest";
import { MeetingBotDueLaunch } from "./MeetingBotDueLaunch";
import type { Meeting } from "../entity/Meeting";
import type { Tenant } from "../entity/Tenant";
import type { Plan } from "../entity/Plan";
import {
	InMemoryTenantMeetingMinuteReservationRepository,
	InMemoryTenantUsageRepository,
} from "./testing/tenantContractInMemoryRepositories";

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

const standardPlan: Plan = {
	id: "standard",
	monthlyAmountExcludingTaxYen: 1000,
	monthlyAmountIncludingTaxYen: 1100,
	includedMeetingMinutes: 60,
	billingPeriod: "monthly",
	stripePriceId: "price_standard",
};

const noContract = () => ({
	findByTenantId: vi.fn().mockResolvedValue(null),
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
		await new MeetingBotDueLaunch({
			meetings,
			tenants,
			contracts: noContract(),
			plans: [],
			usages: new InMemoryTenantUsageRepository(),
			meetingMinuteReservations:
				new InMemoryTenantMeetingMinuteReservationRepository(),
			bots: { start },
		}).run(new Date("2026-12-28T12:00:00Z"));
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
			contracts: noContract(),
			plans: [],
			usages: new InMemoryTenantUsageRepository(),
			meetingMinuteReservations:
				new InMemoryTenantMeetingMinuteReservationRepository(),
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
	it.each([
		["paymentFailed", { status: "paymentFailed" }],
		["awaitingPayment", { status: "awaitingPayment" }],
		["ended", { status: "ended", deletionScheduledAtIso: null }],
	])(
		"does not start a meeting whose active tenant has a %s contract",
		async (_label, contractFields) => {
			const start = vi.fn().mockResolvedValue(undefined);
			await new MeetingBotDueLaunch({
				meetings: {
					listScheduledForBot: vi.fn().mockResolvedValue([meeting("a", "t")]),
				},
				tenants: {
					list: vi.fn().mockResolvedValue([{ id: "t", status: "active" }]),
				},
				contracts: {
					findByTenantId: vi
						.fn()
						.mockResolvedValue({ tenantId: "t", ...contractFields }),
				},
				plans: [],
				usages: new InMemoryTenantUsageRepository(),
				meetingMinuteReservations:
					new InMemoryTenantMeetingMinuteReservationRepository(),
				bots: { start },
			}).run(new Date("2026-12-28T12:00:00Z"));
			expect(start).not.toHaveBeenCalled();
		},
	);

	it("starts a meeting whose active tenant has an active contract", async () => {
		const usages = new InMemoryTenantUsageRepository();
		const start = vi.fn().mockResolvedValue(undefined);
		await new MeetingBotDueLaunch({
			meetings: {
				listScheduledForBot: vi.fn().mockResolvedValue([meeting("a", "t")]),
			},
			tenants: {
				list: vi.fn().mockResolvedValue([{ id: "t", status: "active" }]),
			},
			contracts: {
				findByTenantId: vi.fn().mockResolvedValue({
					tenantId: "t",
					planId: "standard",
					currentPeriodStartIso: "2026-12-01T00:00:00.000Z",
					currentPeriodEndIso: "2027-01-01T00:00:00.000Z",
					cancelRequestedAtIso: null,
					deletionScheduledAtIso: null,
					stripeCustomerId: null,
					stripeSubscriptionId: null,
					lastStripeEventAtIso: null,
					status: "active",
				}),
			},
			plans: [standardPlan],
			usages,
			meetingMinuteReservations:
				new InMemoryTenantMeetingMinuteReservationRepository(usages),
			bots: { start },
		}).run(new Date("2026-12-28T12:00:00Z"));
		expect(start).toHaveBeenCalledWith({
			meetingId: "a",
			endsAt: meeting("a", "t").endsAt,
		});
	});
});
