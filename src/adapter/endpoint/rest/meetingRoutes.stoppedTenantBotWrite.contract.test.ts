import { describe, expect, it } from "vitest";
import type { Plan } from "../../../domain/entity/Plan";
import type { TenantContract } from "../../../domain/entity/TenantContract";
import {
	InMemoryTenantContractRepository,
	InMemoryTenantMeetingMinuteReservationRepository,
	InMemoryTenantUsageRepository,
} from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import type { FacilitatorExtraDeps } from "./featureDeps";
import { makeApp, request, tenant, type ContractMeeting } from "./testApp";

const botAuthorization = { authorization: "Bearer test-bot-token" };

const contractFor = (
	overrides: Partial<TenantContract> & Pick<TenantContract, "status">,
): TenantContract => ({
	tenantId: tenant.id,
	planId: "standard",
	currentPeriodStartIso: "2026-12-01T00:00:00.000Z",
	currentPeriodEndIso: "2027-01-01T00:00:00.000Z",
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	stripeCustomerId: null,
	stripeSubscriptionId: null,
	lastStripeEventAtIso: null,
	...overrides,
});

const standardPlan: Plan = {
	id: "standard",
	monthlyAmountExcludingTaxYen: 1000,
	monthlyAmountIncludingTaxYen: 1100,
	includedMeetingMinutes: 60,
	billingPeriod: "monthly",
	stripePriceId: "price_standard",
};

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
		plans: [standardPlan],
	}) as never;

const stoppedAtIso = "2026-12-20T00:00:00.000Z";
const startedBeforeStop = "2026-12-19T00:00:00.000Z";
const startedAfterStop = "2026-12-21T00:00:00.000Z";

const runningMeeting = (startedAtIso: string | null) => {
	const meeting = {
		id: "meeting-running",
		tenantId: tenant.id,
		organizationId: "organization-root",
		calendarEventId: "event-running",
		title: "会議",
		startsAt: "2026-12-25T01:00:00.000Z",
		endsAt: "2026-12-25T02:00:00.000Z",
		meetUrl: "https://meet.example.test/running",
		status: "recordingAndTranscribing",
		facilitatorId: "facilitator",
		startedAtIso,
	};
	return meeting satisfies ContractMeeting;
};

const json = (method: string, value: unknown): RequestInit => ({
	method,
	headers: { ...botAuthorization, "content-type": "application/json" },
	body: JSON.stringify(value),
});

const meetingPath = "/api/bot/meetings/meeting-running";
const uploads = `${meetingPath}/recording/uploads`;

const writeRoutes = [
	{
		route: "create upload",
		write: "recording",
		path: uploads,
		init: json("POST", { sizeBytes: 3, contentType: "video/mp4" }),
		acceptedStatus: 201,
	},
	{
		route: "upload part",
		write: "recording",
		path: `${uploads}/upload-x/parts/1`,
		init: {
			method: "PUT",
			headers: {
				...botAuthorization,
				"content-type": "application/octet-stream",
			},
			body: new Uint8Array([1, 2, 3]),
		} as RequestInit,
		acceptedStatus: 404,
	},
	{
		route: "complete upload",
		write: "recording",
		path: `${uploads}/upload-x/complete`,
		init: json("POST", { parts: [] }),
		acceptedStatus: 404,
	},
	{
		route: "abort upload",
		write: "recording",
		path: `${uploads}/upload-x`,
		init: { method: "DELETE", headers: botAuthorization } as RequestInit,
		acceptedStatus: 204,
	},
	{
		route: "thumbnail",
		write: "recording",
		path: `${meetingPath}/thumbnail`,
		init: {
			method: "PUT",
			headers: { ...botAuthorization, "content-type": "image/jpeg" },
			body: new Uint8Array([1, 2, 3]),
		} as RequestInit,
		acceptedStatus: 200,
	},
	{
		route: "status",
		write: "meetingStatus",
		path: `${meetingPath}/status`,
		init: json("PUT", { status: "transcribing" }),
		acceptedStatus: 200,
	},
	{
		route: "result",
		write: "result",
		path: `${meetingPath}/result`,
		init: json("PUT", {
			exitCode: 0,
			admitted: true,
			durationSeconds: 60,
			meetStreamJsonl: "",
			voiceConsentJsonl: "",
		}),
		acceptedStatus: 200,
	},
];

const contractStop = (status: "paymentFailed" | "ended" | "awaitingPayment") =>
	contractFor({ status, ...{ stoppedAtIso } });

const situations = [
	{
		situation: "operator stop with an active contract",
		tenantStatus: "stopped" as const,
		contracts: [contractFor({ status: "active" })],
		paid: true,
		startedAtIso: startedBeforeStop,
		accepted: [] as string[],
	},
	{
		situation: "operator stop without paid sign up",
		tenantStatus: "stopped" as const,
		contracts: [],
		paid: false,
		startedAtIso: startedBeforeStop,
		accepted: [],
	},
	...(["paymentFailed", "ended"] as const).flatMap((status) => [
		{
			situation: `${status}, meeting started before the stop`,
			tenantStatus: "active" as const,
			contracts: [contractStop(status)],
			paid: true,
			startedAtIso: startedBeforeStop,
			accepted: ["recording", "meetingStatus", "result"],
		},
		{
			situation: `${status}, meeting started after the stop`,
			tenantStatus: "active" as const,
			contracts: [contractStop(status)],
			paid: true,
			startedAtIso: startedAfterStop,
			accepted: [],
		},
		{
			situation: `${status}, meeting never started`,
			tenantStatus: "active" as const,
			contracts: [contractStop(status)],
			paid: true,
			startedAtIso: null,
			accepted: [],
		},
	]),
	{
		situation: "awaitingPayment",
		tenantStatus: "active" as const,
		contracts: [contractStop("awaitingPayment")],
		paid: true,
		startedAtIso: startedBeforeStop,
		accepted: [],
	},
	{
		situation: "active contract",
		tenantStatus: "active" as const,
		contracts: [contractFor({ status: "active" })],
		paid: true,
		startedAtIso: null,
		accepted: ["recording", "meetingStatus", "result"],
	},
];

const cases = situations.flatMap((situation) =>
	writeRoutes.map((route) => ({
		...situation,
		...route,
		status: situation.accepted.includes(route.write)
			? route.acceptedStatus
			: 403,
	})),
);

describe("bot writes to a stopped tenant", () => {
	it.each(cases)(
		"$route with $situation answers $status",
		async ({
			tenantStatus,
			contracts,
			paid,
			startedAtIso,
			path,
			init,
			status,
		}) => {
			const app = makeApp(
				{
					tenants: [{ ...tenant, status: tenantStatus }],
					meetings: [runningMeeting(startedAtIso)],
				},
				paid ? { extra: extraWith(contracts) } : {},
			);
			const response = await request(app, path, init);
			expect(response.status).toBe(status);
		},
	);
});
