import { describe, expect, it } from "vitest";
import type { Plan } from "../entity/Plan";
import type { TenantContract } from "../entity/TenantContract";
import type { TenantUsage } from "../entity/TenantUsage";
import {
	InMemoryTenantContractRepository,
	InMemoryTenantMeetingMinuteReservationRepository,
	InMemoryTenantUsageRepository,
} from "./testing/tenantContractInMemoryRepositories";
import { MeetingBotLaunchAdmit } from "./MeetingBotLaunchAdmit";

const periodStartIso = "2026-12-01T00:00:00.000Z";
const plan: Plan = {
	id: "standard",
	monthlyAmountExcludingTaxYen: 1000,
	monthlyAmountIncludingTaxYen: 1100,
	includedMeetingMinutes: 60,
	billingPeriod: "monthly",
	stripePriceId: "price_standard",
};
const contract: TenantContract = {
	tenantId: "tenant-a",
	planId: plan.id,
	status: "active",
	currentPeriodStartIso: periodStartIso,
	currentPeriodEndIso: "2027-01-01T00:00:00.000Z",
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	stripeCustomerId: null,
	stripeSubscriptionId: null,
	lastStripeEventAtIso: null,
};
const meeting = (id: string, endsAt: string) => ({
	id,
	tenantId: "tenant-a",
	startsAt: "2026-12-25T20:00:00Z",
	endsAt,
});

describe("MeetingBotLaunchAdmit", () => {
	it.each([
		{
			label: "a tenant without a contract is admitted and reserves nothing",
			contract: null,
			usedMinutes: 0,
			heldMinutes: 0,
			endsAt: "2026-12-25T21:00:00Z",
			admitted: true,
			reservedMinutes: null,
		},
		{
			label: "a start is admitted with its planned length rounded up",
			contract,
			usedMinutes: 0,
			heldMinutes: 0,
			endsAt: "2026-12-25T21:00:30Z",
			admitted: true,
			reservedMinutes: 61,
		},
		{
			label:
				"a start is refused when used and other reserved minutes reach the limit",
			contract,
			usedMinutes: 30,
			heldMinutes: 30,
			endsAt: "2026-12-25T21:00:00Z",
			admitted: false,
			reservedMinutes: null,
		},
	])(
		"$label",
		async ({
			contract: tenantContract,
			usedMinutes,
			heldMinutes,
			endsAt,
			admitted,
			reservedMinutes,
		}) => {
			const usageRows: TenantUsage[] =
				usedMinutes > 0
					? [
							{
								tenantId: "tenant-a",
								periodStartIso,
								meetingId: "usage-before",
								usedMinutes,
							},
						]
					: [];
			const usages = new InMemoryTenantUsageRepository();
			for (const row of usageRows) await usages.add(row);
			const reservations = new InMemoryTenantMeetingMinuteReservationRepository(
				usages,
			);
			if (heldMinutes > 0)
				await reservations.reserve(
					{
						tenantId: "tenant-a",
						periodStartIso,
						meetingId: "meeting-other",
						reservedMinutes: heldMinutes,
						expiresAtIso: "2026-12-26T21:00:00.000Z",
					},
					Number.MAX_SAFE_INTEGER,
					"2026-12-25T20:00:00.000Z",
				);
			const result = await MeetingBotLaunchAdmit(
				{
					contracts: new InMemoryTenantContractRepository(
						tenantContract ? [tenantContract] : [],
					),
					plans: [plan],
					usages,
					meetingMinuteReservations: reservations,
				},
				{
					meeting: meeting("meeting-target", endsAt),
					nowIso: "2026-12-25T20:00:00.000Z",
				},
			);
			expect(result.admitted).toBe(admitted);
			if (result.admitted) expect(result.reservedMinutes).toBe(reservedMinutes);
			else expect(result.reason).toBe("includedMeetingMinutesReached");
		},
	);
});
