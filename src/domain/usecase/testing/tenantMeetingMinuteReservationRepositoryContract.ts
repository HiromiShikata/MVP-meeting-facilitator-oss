import { describe, expect, it } from "vitest";
import type { TenantMeetingMinuteReservation } from "../../entity/TenantMeetingMinuteReservation";
import type { TenantMeetingMinuteReservationRepository } from "../adapter-interface/repository/TenantMeetingMinuteReservationRepository";
import type { TenantUsageRepository } from "../adapter-interface/repository/TenantUsageRepository";

export type TenantMeetingMinuteReservationContractContext = {
	reservations: TenantMeetingMinuteReservationRepository;
	usages: TenantUsageRepository;
};

const tenantId = "tenant-a";
const otherTenantId = "tenant-b";
const periodStartIso = "2026-12-01T00:00:00.000Z";
const previousPeriodStartIso = "2026-11-01T00:00:00.000Z";
const unlimitedMinutes = Number.MAX_SAFE_INTEGER;
const nowIso = "2026-12-28T12:00:00.000Z";
const seededAtIso = "2026-12-20T00:00:00.000Z";
const liveExpiresAtIso = "2026-12-29T12:00:00.000Z";

const reservationOf = (
	meetingId: string,
	reservedMinutes: number,
	overrides: Partial<
		Pick<
			TenantMeetingMinuteReservation,
			"tenantId" | "periodStartIso" | "expiresAtIso"
		>
	> = {},
): TenantMeetingMinuteReservation => ({
	tenantId,
	periodStartIso,
	meetingId,
	reservedMinutes,
	expiresAtIso: liveExpiresAtIso,
	...overrides,
});

const reservedMinutesOf = async (
	repository: TenantMeetingMinuteReservationRepository,
	meetingId: string,
	scope: { tenantId: string; periodStartIso: string } = {
		tenantId,
		periodStartIso,
	},
) =>
	(await repository.listByPeriod(scope.tenantId, scope.periodStartIso))
		.filter((row) => row.meetingId === meetingId)
		.map((row) => row.reservedMinutes);

type AdmissionCase = {
	label: string;
	usedMinutes: number;
	heldMinutes: Array<{
		meetingId: string;
		reservedMinutes: number;
		expiresAtIso?: string;
	}>;
	includedMinutes: number;
	reservedMinutes: number;
	admitted: boolean;
	targetRowsAfter: number[];
};

const admissionCases: AdmissionCase[] = [
	{
		label:
			"a meeting whose planned length exceeds the limit is admitted when nothing is used",
		usedMinutes: 0,
		heldMinutes: [],
		includedMinutes: 60,
		reservedMinutes: 90,
		admitted: true,
		targetRowsAfter: [90],
	},
	{
		label:
			"a start is refused when used minutes already reach the included minutes",
		usedMinutes: 60,
		heldMinutes: [],
		includedMinutes: 60,
		reservedMinutes: 60,
		admitted: false,
		targetRowsAfter: [],
	},
	{
		label:
			"a start is refused when other meetings' reserved minutes reach the included minutes",
		usedMinutes: 0,
		heldMinutes: [{ meetingId: "meeting-other", reservedMinutes: 60 }],
		includedMinutes: 60,
		reservedMinutes: 60,
		admitted: false,
		targetRowsAfter: [],
	},
	{
		label:
			"a second running meeting is admitted while the sum stays below the included minutes",
		usedMinutes: 0,
		heldMinutes: [{ meetingId: "meeting-other", reservedMinutes: 60 }],
		includedMinutes: 1800,
		reservedMinutes: 60,
		admitted: true,
		targetRowsAfter: [60],
	},
	{
		label:
			"a start is refused while a running meeting holds the last reserved minutes",
		usedMinutes: 1750,
		heldMinutes: [{ meetingId: "meeting-other", reservedMinutes: 60 }],
		includedMinutes: 1800,
		reservedMinutes: 60,
		admitted: false,
		targetRowsAfter: [],
	},
	{
		label:
			"a start is admitted once the running meeting that held minutes is gone",
		usedMinutes: 1750,
		heldMinutes: [],
		includedMinutes: 1800,
		reservedMinutes: 60,
		admitted: true,
		targetRowsAfter: [60],
	},
	{
		label:
			"a repeated reservation of the same meeting is admitted and not counted twice",
		usedMinutes: 0,
		heldMinutes: [{ meetingId: "meeting-target", reservedMinutes: 60 }],
		includedMinutes: 60,
		reservedMinutes: 60,
		admitted: true,
		targetRowsAfter: [60],
	},
	{
		label:
			"a reservation expiring exactly at the present time is ignored when a start is judged",
		usedMinutes: 0,
		heldMinutes: [
			{
				meetingId: "meeting-other",
				reservedMinutes: 60,
				expiresAtIso: nowIso,
			},
		],
		includedMinutes: 60,
		reservedMinutes: 60,
		admitted: true,
		targetRowsAfter: [60],
	},
	{
		label:
			"a reservation expiring one millisecond after the present time still counts",
		usedMinutes: 0,
		heldMinutes: [
			{
				meetingId: "meeting-other",
				reservedMinutes: 60,
				expiresAtIso: "2026-12-28T12:00:00.001Z",
			},
		],
		includedMinutes: 60,
		reservedMinutes: 60,
		admitted: false,
		targetRowsAfter: [],
	},
	{
		label:
			"an expired reservation is ignored while the used minutes stay below the included minutes",
		usedMinutes: 30,
		heldMinutes: [
			{
				meetingId: "meeting-other",
				reservedMinutes: 30,
				expiresAtIso: "2026-12-28T11:00:00.000Z",
			},
		],
		includedMinutes: 60,
		reservedMinutes: 60,
		admitted: true,
		targetRowsAfter: [60],
	},
	{
		label:
			"an expired reservation is ignored but used minutes that reach the included minutes still refuse a start",
		usedMinutes: 60,
		heldMinutes: [
			{
				meetingId: "meeting-other",
				reservedMinutes: 30,
				expiresAtIso: "2026-12-28T11:00:00.000Z",
			},
		],
		includedMinutes: 60,
		reservedMinutes: 60,
		admitted: false,
		targetRowsAfter: [],
	},
];

export function describeTenantMeetingMinuteReservationRepositoryContract(
	implementation: string,
	create: () =>
		| Promise<TenantMeetingMinuteReservationContractContext>
		| TenantMeetingMinuteReservationContractContext,
) {
	describe(`${implementation} tenant meeting minute reservations`, () => {
		it("admits or refuses a start by used minutes and other meetings' unexpired reserved minutes", async () => {
			for (const testCase of admissionCases) {
				const context = await create();
				if (testCase.usedMinutes > 0)
					await context.usages.add({
						tenantId,
						periodStartIso,
						meetingId: "usage-before",
						usedMinutes: testCase.usedMinutes,
					});
				for (const held of testCase.heldMinutes)
					expect(
						await context.reservations.reserve(
							reservationOf(held.meetingId, held.reservedMinutes, {
								expiresAtIso: held.expiresAtIso ?? liveExpiresAtIso,
							}),
							unlimitedMinutes,
							seededAtIso,
						),
						`${testCase.label}: seeding ${held.meetingId}`,
					).toBe(true);
				const admitted = await context.reservations.reserve(
					reservationOf("meeting-target", testCase.reservedMinutes),
					testCase.includedMinutes,
					nowIso,
				);
				expect(admitted, testCase.label).toBe(testCase.admitted);
				expect(
					await reservedMinutesOf(context.reservations, "meeting-target"),
					testCase.label,
				).toEqual(testCase.targetRowsAfter);
			}
		});

		it("admits exactly one of two simultaneous starts that compete for the last free minutes", async () => {
			const context = await create();
			await context.usages.add({
				tenantId,
				periodStartIso,
				meetingId: "usage-before",
				usedMinutes: 55,
			});
			const outcomes = await Promise.all([
				context.reservations.reserve(
					reservationOf("meeting-a", 60),
					60,
					nowIso,
				),
				context.reservations.reserve(
					reservationOf("meeting-b", 60),
					60,
					nowIso,
				),
			]);
			expect(outcomes.filter((admitted) => admitted)).toHaveLength(1);
			const rows = [
				...(await reservedMinutesOf(context.reservations, "meeting-a")),
				...(await reservedMinutesOf(context.reservations, "meeting-b")),
			];
			expect(rows).toHaveLength(1);
		});

		it("counts only the used and reserved minutes of the same tenant and contract period", async () => {
			const context = await create();
			await context.usages.add({
				tenantId: otherTenantId,
				periodStartIso,
				meetingId: "usage-other-tenant",
				usedMinutes: 60,
			});
			expect(
				await context.reservations.reserve(
					reservationOf("meeting-previous-period", 60, {
						periodStartIso: previousPeriodStartIso,
					}),
					unlimitedMinutes,
					nowIso,
				),
			).toBe(true);
			expect(
				await context.reservations.reserve(
					reservationOf("meeting-other-tenant", 60, {
						tenantId: otherTenantId,
					}),
					unlimitedMinutes,
					nowIso,
				),
			).toBe(true);
			expect(
				await context.reservations.reserve(
					reservationOf("meeting-target", 60),
					60,
					nowIso,
				),
			).toBe(true);
			expect(
				await reservedMinutesOf(context.reservations, "meeting-target"),
			).toEqual([60]);
		});

		it("frees the reserved minutes of a released meeting for the next start", async () => {
			const context = await create();
			expect(
				await context.reservations.reserve(
					reservationOf("meeting-a", 60),
					60,
					nowIso,
				),
			).toBe(true);
			expect(
				await context.reservations.reserve(
					reservationOf("meeting-b", 60),
					60,
					nowIso,
				),
			).toBe(false);
			await context.reservations.release("meeting-a");
			expect(
				await reservedMinutesOf(context.reservations, "meeting-a"),
			).toEqual([]);
			expect(
				await context.reservations.reserve(
					reservationOf("meeting-b", 60),
					60,
					nowIso,
				),
			).toBe(true);
			expect(
				await reservedMinutesOf(context.reservations, "meeting-b"),
			).toEqual([60]);
		});

		it("renews the expiry of a meeting's reservation when the same meeting starts again", async () => {
			const context = await create();
			const firstStartIso = "2026-12-28T12:00:00.000Z";
			const repeatStartIso = "2026-12-28T12:40:00.000Z";
			const otherStartIso = "2026-12-28T14:00:00.000Z";
			const renewedExpiresAtIso = "2026-12-29T13:00:00.000Z";
			expect(
				await context.reservations.reserve(
					reservationOf("meeting-target", 60, {
						expiresAtIso: "2026-12-28T12:30:00.000Z",
					}),
					60,
					firstStartIso,
				),
			).toBe(true);
			expect(
				await context.reservations.reserve(
					reservationOf("meeting-target", 60, {
						expiresAtIso: renewedExpiresAtIso,
					}),
					60,
					repeatStartIso,
				),
			).toBe(true);
			expect(
				(
					await context.reservations.listByPeriod(tenantId, periodStartIso)
				).filter((row) => row.meetingId === "meeting-target"),
			).toEqual([
				{
					tenantId,
					periodStartIso,
					meetingId: "meeting-target",
					reservedMinutes: 60,
					expiresAtIso: renewedExpiresAtIso,
				},
			]);
			expect(
				await context.reservations.reserve(
					reservationOf("meeting-other", 60, {
						expiresAtIso: "2026-12-29T15:00:00.000Z",
					}),
					60,
					otherStartIso,
				),
			).toBe(false);
			expect(
				await reservedMinutesOf(context.reservations, "meeting-other"),
			).toEqual([]);
		});
	});
}
