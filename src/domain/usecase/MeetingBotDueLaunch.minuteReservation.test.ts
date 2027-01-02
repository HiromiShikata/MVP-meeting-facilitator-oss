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

const meeting = (
	id: string,
	tenantId: string,
	startsAt = "2026-12-28T12:00:00Z",
	endsAt = "2026-12-28T13:00:00Z",
): Meeting => ({
	id,
	tenantId,
	organizationId: "org",
	calendarEventId: id,
	title: id,
	startsAt,
	endsAt,
	meetUrl: "https://meet.example.com/test",
	status: "scheduled",
	facilitatorId: null,
});

const contract = (tenantId: string): TenantContract => ({
	tenantId,
	planId: plan.id,
	status: "active",
	currentPeriodStartIso: PERIOD_START,
	currentPeriodEndIso: "2027-01-01T00:00:00.000Z",
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	stripeCustomerId: null,
	stripeSubscriptionId: null,
	lastStripeEventAtIso: null,
});

const activeTenant = (id: string) => ({ id, status: "active" }) as Tenant;

const setUp = async (input: {
	meetings: Meeting[];
	contracts: TenantContract[];
	usedMinutes?: Record<string, number>;
}) => {
	const usages = new InMemoryTenantUsageRepository();
	for (const [tenantId, usedMinutes] of Object.entries(input.usedMinutes ?? {}))
		await usages.add({
			tenantId,
			periodStartIso: PERIOD_START,
			meetingId: `used-${tenantId}`,
			usedMinutes,
		});
	const reservations = new InMemoryTenantMeetingMinuteReservationRepository(
		usages,
	);
	const scheduled = new Map(input.meetings.map((row) => [row.id, row]));
	const failed: string[] = [];
	const start = vi.fn().mockResolvedValue(undefined);
	const failures = new MeetingBotFailureRecord({
		meetings: {
			markFailed: async (id: string) => {
				failed.push(id);
				scheduled.delete(id);
				return "marked" as const;
			},
		},
	});
	const launch = new MeetingBotDueLaunch({
		meetings: {
			listScheduledForBot: vi.fn(async () => [...scheduled.values()]),
		},
		tenants: {
			list: vi
				.fn()
				.mockResolvedValue(
					["paid", "other", "free"].map((id) => activeTenant(id)),
				),
		},
		contracts: new InMemoryTenantContractRepository(input.contracts),
		plans: [plan],
		usages,
		meetingMinuteReservations: reservations,
		bots: { start },
		failures,
	});
	return { launch, start, reservations, failed };
};

describe("MeetingBotDueLaunch minute reservation", () => {
	it.each([
		{
			label: "usage alone reaches the limit",
			usedMinutes: 60,
			otherReserved: 0,
		},
		{
			label: "usage plus another running reservation reaches the limit",
			usedMinutes: 50,
			otherReserved: 10,
		},
	])(
		"does not start a due meeting and does not throw when $label",
		async ({ usedMinutes, otherReserved }) => {
			const h = await setUp({
				meetings: [meeting("due", "paid")],
				contracts: [contract("paid")],
				usedMinutes: { paid: usedMinutes },
			});
			if (otherReserved > 0)
				expect(
					await h.reservations.reserve(
						{
							tenantId: "paid",
							periodStartIso: PERIOD_START,
							meetingId: "running",
							reservedMinutes: otherReserved,
							expiresAtIso: "2026-12-29T12:00:00.000Z",
						},
						plan.includedMeetingMinutes,
						NOW.toISOString(),
					),
				).toBe(true);
			await expect(h.launch.run(NOW)).resolves.toBeUndefined();
			expect(h.start).not.toHaveBeenCalled();
		},
	);

	it("still starts due meetings of other tenants in the same run", async () => {
		const h = await setUp({
			meetings: [
				meeting("over", "paid"),
				meeting("ok", "other"),
				meeting("free", "free"),
			],
			contracts: [contract("paid"), contract("other")],
			usedMinutes: { paid: 60 },
		});
		await expect(h.launch.run(NOW)).resolves.toBeUndefined();
		const startedIds = h.start.mock.calls.map(([arg]) => arg.meetingId).sort();
		expect(startedIds).toEqual(["free", "ok"]);
	});

	it("records a refused due meeting as failed once and does not record it again on later runs", async () => {
		const h = await setUp({
			meetings: [meeting("due", "paid")],
			contracts: [contract("paid")],
			usedMinutes: { paid: 60 },
		});
		await expect(h.launch.run(NOW)).resolves.toBeUndefined();
		await expect(
			h.launch.run(new Date("2026-12-28T12:01:00Z")),
		).resolves.toBeUndefined();
		expect(h.failed).toEqual(["due"]);
		expect(h.start).not.toHaveBeenCalled();
	});

	it("reserves the planned length rounded up to whole minutes exactly once for an admitted meeting", async () => {
		const h = await setUp({
			meetings: [
				meeting("due", "paid", "2026-12-28T12:00:00Z", "2026-12-28T13:00:15Z"),
			],
			contracts: [contract("paid")],
			usedMinutes: { paid: 0 },
		});
		const reserveSpy = vi.spyOn(h.reservations, "reserve");
		await h.launch.run(NOW);
		expect(reserveSpy).toHaveBeenCalledTimes(1);
		expect(reserveSpy).toHaveBeenCalledWith(
			{
				tenantId: "paid",
				periodStartIso: PERIOD_START,
				meetingId: "due",
				reservedMinutes: 61,
				expiresAtIso: "2026-12-29T13:00:15.000Z",
			},
			plan.includedMeetingMinutes,
			NOW.toISOString(),
		);
		expect(await h.reservations.listByPeriod("paid", PERIOD_START)).toEqual([
			expect.objectContaining({
				meetingId: "due",
				reservedMinutes: 61,
				expiresAtIso: "2026-12-29T13:00:15.000Z",
			}),
		]);
		expect(h.start).toHaveBeenCalledTimes(1);
	});

	it("starts exactly one of two due meetings of one tenant when there is room for one more", async () => {
		const h = await setUp({
			meetings: [meeting("a", "paid"), meeting("b", "paid")],
			contracts: [contract("paid")],
			usedMinutes: { paid: 0 },
		});
		await expect(h.launch.run(NOW)).resolves.toBeUndefined();
		expect(h.start).toHaveBeenCalledTimes(1);
		expect(
			await h.reservations.listByPeriod("paid", PERIOD_START),
		).toHaveLength(1);
		const startedId = h.start.mock.calls[0][0].meetingId;
		expect(h.failed).toEqual(["a", "b"].filter((id) => id !== startedId));
	});

	it("releases the reservation when starting the bot fails", async () => {
		const h = await setUp({
			meetings: [meeting("due", "paid")],
			contracts: [contract("paid")],
			usedMinutes: { paid: 0 },
		});
		let reservedDuringStart: unknown[] = [];
		h.start.mockImplementationOnce(async () => {
			reservedDuringStart = await h.reservations.listByPeriod(
				"paid",
				PERIOD_START,
			);
			throw new Error("bot start failed");
		});
		await expect(h.launch.run(NOW)).rejects.toBeInstanceOf(AggregateError);
		expect(reservedDuringStart).toEqual([
			expect.objectContaining({ meetingId: "due", reservedMinutes: 60 }),
		]);
		expect(await h.reservations.listByPeriod("paid", PERIOD_START)).toEqual([]);
	});

	it("starts a due meeting of a tenant without a contract and reserves nothing", async () => {
		const h = await setUp({
			meetings: [meeting("free", "free")],
			contracts: [],
			usedMinutes: { free: 999 },
		});
		const reserveSpy = vi.spyOn(h.reservations, "reserve");
		await expect(h.launch.run(NOW)).resolves.toBeUndefined();
		expect(h.start).toHaveBeenCalledWith({
			meetingId: "free",
			endsAt: "2026-12-28T13:00:00Z",
		});
		expect(reserveSpy).not.toHaveBeenCalled();
		expect(await h.reservations.listByPeriod("free", PERIOD_START)).toEqual([]);
	});
});
