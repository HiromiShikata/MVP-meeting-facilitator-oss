import { describe, expect, it } from "vitest";
import type { Plan } from "../../../domain/entity/Plan";
import type { TenantContract } from "../../../domain/entity/TenantContract";
import { InMemoryMeetingRecordRepository } from "../../../domain/usecase/testing/inMemoryRepositories";
import {
	InMemoryTenantContractRepository,
	InMemoryTenantMeetingMinuteReservationRepository,
	InMemoryTenantUsageRepository,
} from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import type { FacilitatorExtraDeps } from "./featureDeps";
import { makeApp, request, tenant, type ContractMeeting } from "./testApp";

const stopInstant = "2026-12-25T02:00:00.000Z";
const startedBeforeStop = "2026-12-25T01:30:00.000Z";
const startedAfterStop = "2026-12-25T02:30:00.000Z";

const plan: Plan = {
	id: "standard",
	monthlyAmountExcludingTaxYen: 1000,
	monthlyAmountIncludingTaxYen: 1100,
	includedMeetingMinutes: 60,
	billingPeriod: "monthly",
	stripePriceId: "price_standard",
};

const contractFor = (status: TenantContract["status"]): TenantContract => ({
	tenantId: tenant.id,
	planId: plan.id,
	currentPeriodStartIso: "2026-12-01T00:00:00.000Z",
	currentPeriodEndIso: "2027-01-01T00:00:00.000Z",
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	stripeCustomerId: null,
	stripeSubscriptionId: null,
	lastStripeEventAtIso: null,
	status,
	stoppedAtIso: stopInstant,
});

const extraWith = (contracts: TenantContract[]): FacilitatorExtraDeps =>
	({
		identity: {},
		accountSecurity: {},
		audit: {},
		operatorErrors: {},
		paidSignUp: { signUp: {}, billing: {} },
		contracts: new InMemoryTenantContractRepository(contracts),
		usages: new InMemoryTenantUsageRepository(),
		meetingMinuteReservations:
			new InMemoryTenantMeetingMinuteReservationRepository(),
		plans: [plan],
	}) as never;

const meetingStartedAt = (startedAtIso: string | null): ContractMeeting => ({
	id: "meeting-consent-refused",
	tenantId: tenant.id,
	organizationId: "organization-root",
	calendarEventId: "event-consent-refused",
	title: "Consent refused meeting",
	startsAt: "2026-12-25T01:00:00.000Z",
	endsAt: "2026-12-25T02:00:00.000Z",
	meetUrl: "https://meet.example.test/consent-refused",
	status: "askingConsent",
	facilitatorId: "facilitator",
	startedAtIso,
});

const cases = [
	{
		label: "payment failed, meeting started before the stop",
		tenantStatus: "active" as const,
		contract: contractFor("paymentFailed"),
		startedAtIso: startedBeforeStop,
		status: 200,
		recordingDeleted: true,
	},
	{
		label: "contract ended, meeting started before the stop",
		tenantStatus: "active" as const,
		contract: contractFor("ended"),
		startedAtIso: startedBeforeStop,
		status: 200,
		recordingDeleted: true,
	},
	{
		label: "payment failed, meeting started after the stop",
		tenantStatus: "active" as const,
		contract: contractFor("paymentFailed"),
		startedAtIso: startedAfterStop,
		status: 403,
		recordingDeleted: false,
	},
	{
		label: "payment failed, meeting without a start instant",
		tenantStatus: "active" as const,
		contract: contractFor("paymentFailed"),
		startedAtIso: null,
		status: 403,
		recordingDeleted: false,
	},
	{
		label: "stopped by the operator, meeting started before the stop",
		tenantStatus: "stopped" as const,
		contract: contractFor("paymentFailed"),
		startedAtIso: startedBeforeStop,
		status: 403,
		recordingDeleted: false,
	},
];

describe("a consent-refused terminal status for a meeting of a stopped tenant", () => {
	it.each(cases)("$label", async (testCase) => {
		const meetingId = "meeting-consent-refused";
		const records = new InMemoryMeetingRecordRepository();
		await records.seedRecording({
			meetingId,
			objectKey: `meetings/${meetingId}/recording.mp4`,
			thumbnailKey: `meetings/${meetingId}/thumbnail.jpg`,
			durationSeconds: 30,
			sizeBytes: 3,
		});
		const app = makeApp(
			{
				tenants: [{ ...tenant, status: testCase.tenantStatus }],
				meetings: [meetingStartedAt(testCase.startedAtIso)],
			},
			{
				extra: extraWith([testCase.contract]),
				meetingRecords: records,
			},
		);
		const response = await request(
			app,
			`/api/bot/meetings/${meetingId}/status`,
			{
				method: "PUT",
				headers: {
					authorization: "Bearer test-bot-token",
					"content-type": "application/json",
				},
				body: JSON.stringify({ status: "refused" }),
			},
		);
		expect(response.status).toBe(testCase.status);
		const recordingAfter = await records.findRecording(meetingId);
		expect(recordingAfter === null).toBe(testCase.recordingDeleted);
	});
});
