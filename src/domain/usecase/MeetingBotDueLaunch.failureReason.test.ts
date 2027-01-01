import { describe, expect, it, vi } from "vitest";
import { MeetingBotDueLaunch } from "./MeetingBotDueLaunch";
import { MeetingBotFailureRecord } from "./MeetingBotFailureRecord";
import {
	InMemoryTenantContractRepository,
	InMemoryTenantMeetingMinuteReservationRepository,
	InMemoryTenantUsageRepository,
} from "./testing/tenantContractInMemoryRepositories";
import type { Meeting } from "../entity/Meeting";
import type { Plan } from "../entity/Plan";
import type { Tenant } from "../entity/Tenant";
import type { TenantContract } from "../entity/TenantContract";

const NOW = new Date("2026-12-28T12:00:00Z");
const PERIOD_START = "2026-12-01T00:00:00.000Z";

const plan: Plan = {
	id: "plan-60",
	monthlyAmountExcludingTaxYen: 1000,
	monthlyAmountIncludingTaxYen: 1100,
	includedMeetingMinutes: 60,
	billingPeriod: "monthly",
	stripePriceId: "price_example",
};

const dueMeeting: Meeting = {
	id: "due",
	tenantId: "paid",
	organizationId: "org",
	calendarEventId: "due",
	title: "due",
	startsAt: "2026-12-28T12:00:00Z",
	endsAt: "2026-12-28T13:00:00Z",
	meetUrl: "https://meet.example.com/test",
	status: "scheduled",
	facilitatorId: null,
};

const activeContract: TenantContract = {
	tenantId: "paid",
	planId: plan.id,
	status: "active",
	currentPeriodStartIso: PERIOD_START,
	currentPeriodEndIso: "2027-01-01T00:00:00.000Z",
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	stripeCustomerId: null,
	stripeSubscriptionId: null,
	lastStripeEventAtIso: null,
};

const activeTenant = { id: "paid", status: "active" } as Tenant;

async function setUp(input: { usedMinutes: number; startFails?: boolean }) {
	const usages = new InMemoryTenantUsageRepository();
	await usages.add({
		tenantId: "paid",
		periodStartIso: PERIOD_START,
		meetingId: "used-paid",
		usedMinutes: input.usedMinutes,
	});
	const reservations = new InMemoryTenantMeetingMinuteReservationRepository(
		usages,
	);
	const recorded: { id: string; reason: string }[] = [];
	const markFailed = vi.fn(async (id: string, reason: string) => {
		recorded.push({ id, reason });
		return "marked" as const;
	});
	const start = input.startFails
		? vi.fn().mockRejectedValue(new Error("bot start down"))
		: vi.fn().mockResolvedValue(undefined);
	const launch = new MeetingBotDueLaunch({
		meetings: {
			listScheduledForBot: vi.fn(async () => [dueMeeting]),
		},
		tenants: { list: vi.fn().mockResolvedValue([activeTenant]) },
		contracts: new InMemoryTenantContractRepository([activeContract]),
		plans: [plan],
		usages,
		meetingMinuteReservations: reservations,
		bots: { start },
		failures: new MeetingBotFailureRecord({ meetings: { markFailed } }),
	});
	return { launch, recorded, start, markFailed };
}

describe("MeetingBotDueLaunch failure reason", () => {
	it("records the included-minutes reason on the meeting when the cap stops the launch", async () => {
		const h = await setUp({ usedMinutes: 60 });
		await h.launch.run(NOW);
		expect(h.start).not.toHaveBeenCalled();
		expect(h.recorded).toEqual([
			{ id: "due", reason: "includedMeetingMinutesReached" },
		]);
	});

	it("does not record the cap reason when the bot fails to start", async () => {
		const h = await setUp({ usedMinutes: 0, startFails: true });
		await expect(h.launch.run(NOW)).rejects.toThrow(
			"Meeting bot launches failed",
		);
		expect(h.markFailed).not.toHaveBeenCalled();
	});

	it("does not record any reason when the meeting is launched within the cap", async () => {
		const h = await setUp({ usedMinutes: 0 });
		await h.launch.run(NOW);
		expect(h.start).toHaveBeenCalledTimes(1);
		expect(h.markFailed).not.toHaveBeenCalled();
	});
});
