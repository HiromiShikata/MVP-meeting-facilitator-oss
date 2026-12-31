import { describe, expect, it } from "vitest";
import type { Plan } from "../../../domain/entity/Plan";
import type { TenantContract } from "../../../domain/entity/TenantContract";
import {
	InMemoryTenantContractRepository,
	InMemoryTenantMeetingMinuteReservationRepository,
	InMemoryTenantUsageRepository,
} from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import type { FacilitatorExtraDeps } from "./featureDeps";
import {
	makeApp,
	otherTenant,
	request,
	tenant,
	type ContractMeeting,
} from "./testApp";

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

const scheduledMeeting: ContractMeeting = {
	id: "meeting-scheduled",
	tenantId: tenant.id,
	organizationId: "organization-root",
	calendarEventId: "event-scheduled",
	title: "会議",
	startsAt: "2026-12-25T01:00:00.000Z",
	endsAt: "2026-12-25T02:00:00.000Z",
	meetUrl: "https://meet.example.test/scheduled",
	status: "scheduled",
	facilitatorId: "facilitator",
};

const runningMeeting: ContractMeeting = {
	...scheduledMeeting,
	id: "meeting-running",
	calendarEventId: "event-running",
	meetUrl: "https://meet.example.test/running",
	status: "recordingAndTranscribing",
	startedAtIso: "2026-12-25T01:30:00.000Z",
};

const foreignScheduledMeeting: ContractMeeting = {
	...scheduledMeeting,
	id: "meeting-foreign-scheduled",
	tenantId: otherTenant.id,
	calendarEventId: "event-foreign-scheduled",
	organizationId: "organization-foreign",
};

const foreignRunningMeeting: ContractMeeting = {
	...runningMeeting,
	id: "meeting-foreign-running",
	tenantId: otherTenant.id,
	calendarEventId: "event-foreign-running",
	organizationId: "organization-foreign",
};

const json = (value: unknown): RequestInit => ({
	headers: { ...botAuthorization, "content-type": "application/json" },
	method: "PUT",
	body: JSON.stringify(value),
});

const invitation = {
	tenantSlug: tenant.slug,
	title: "会議",
	startsAt: "2026-12-25T03:00:00.000Z",
	endsAt: "2026-12-25T04:00:00.000Z",
	meetUrl: "https://meet.example.test/invitation",
	organizerEmail: "organizer@example.com",
	cancelled: false,
	attendees: [],
};

const deliveryBody = (contentType: string, body: Uint8Array): RequestInit => ({
	headers: { ...botAuthorization, "content-type": contentType },
	method: "PUT",
	body,
});

const postJson = (value: unknown): RequestInit => ({
	headers: { ...botAuthorization, "content-type": "application/json" },
	method: "POST",
	body: JSON.stringify(value),
});

const deleteRequest: RequestInit = {
	headers: botAuthorization,
	method: "DELETE",
};

const uploadPartBytes = new Uint8Array([1, 2, 3]);

type UploadIds = { uploadId: string; etag: string };

type BotRoute = {
	label: string;
	kind: "active" | "delivery";
	path: string | ((ids: UploadIds) => string);
	init: RequestInit | ((ids: UploadIds) => RequestInit);
	prepare?: "upload" | "uploadedPart";
	openStatus: number;
	openCode?: string;
};

const resolveRoute = <T>(
	value: T | ((ids: UploadIds) => T),
	ids: UploadIds,
): T =>
	typeof value === "function" ? (value as (ids: UploadIds) => T)(ids) : value;

const runningUploads = "/api/bot/meetings/meeting-running/recording/uploads";

const prepareUpload = async (
	app: ReturnType<typeof makeApp>,
	prepare: "upload" | "uploadedPart",
): Promise<UploadIds> => {
	const created = await request(
		app,
		runningUploads,
		postJson({
			sizeBytes: uploadPartBytes.byteLength,
			contentType: "video/mp4",
		}),
	);
	expect(created.status).toBe(201);
	const { uploadId } = (await created.json()) as { uploadId: string };
	if (prepare === "upload") return { uploadId, etag: "" };
	const part = await request(
		app,
		`${runningUploads}/${uploadId}/parts/1`,
		deliveryBody("application/octet-stream", uploadPartBytes),
	);
	expect(part.status).toBe(200);
	const { etag } = (await part.json()) as { etag: string };
	return { uploadId, etag };
};

const botRoutes: BotRoute[] = [
	{
		label: "PUT /api/bot/invitations/:calendarEventId",
		kind: "active",
		path: "/api/bot/invitations/event-invited",
		init: json(invitation),
		openStatus: 200,
	},
	{
		label: "GET /api/bot/meetings/due",
		kind: "active",
		path: "/api/bot/meetings/due?tenantSlug=kakuu&before=2026-12-25T21:00:00Z",
		init: { headers: botAuthorization },
		openStatus: 200,
	},
	{
		label: "POST /api/bot/meetings/:id/launch",
		kind: "active",
		path: "/api/bot/meetings/meeting-scheduled/launch",
		init: { method: "POST", headers: botAuthorization },
		openStatus: 409,
		openCode: "external_speaker_unknown",
	},
	{
		label: "PUT /api/bot/meetings/:id/status",
		kind: "delivery",
		path: "/api/bot/meetings/meeting-running/status",
		init: json({ status: "transcribing" }),
		openStatus: 200,
	},
	{
		label: "POST /api/bot/meetings/:id/recording/uploads",
		kind: "delivery",
		path: runningUploads,
		init: postJson({
			sizeBytes: uploadPartBytes.byteLength,
			contentType: "video/mp4",
		}),
		openStatus: 201,
	},
	{
		label:
			"PUT /api/bot/meetings/:id/recording/uploads/:uploadId/parts/:partNumber",
		kind: "delivery",
		prepare: "upload",
		path: ({ uploadId }) => `${runningUploads}/${uploadId}/parts/1`,
		init: deliveryBody("application/octet-stream", uploadPartBytes),
		openStatus: 200,
	},
	{
		label: "POST /api/bot/meetings/:id/recording/uploads/:uploadId/complete",
		kind: "delivery",
		prepare: "uploadedPart",
		path: ({ uploadId }) => `${runningUploads}/${uploadId}/complete`,
		init: ({ etag }) => postJson({ parts: [{ partNumber: 1, etag }] }),
		openStatus: 200,
	},
	{
		label: "DELETE /api/bot/meetings/:id/recording/uploads/:uploadId",
		kind: "delivery",
		prepare: "upload",
		path: ({ uploadId }) => `${runningUploads}/${uploadId}`,
		init: deleteRequest,
		openStatus: 204,
	},
	{
		label: "PUT /api/bot/meetings/:id/thumbnail",
		kind: "delivery",
		path: "/api/bot/meetings/meeting-running/thumbnail",
		init: deliveryBody("image/jpeg", new Uint8Array([1, 2, 3])),
		openStatus: 200,
	},
	{
		label: "PUT /api/bot/meetings/:id/result",
		kind: "delivery",
		path: "/api/bot/meetings/meeting-running/result",
		init: json({
			exitCode: 0,
			admitted: true,
			durationSeconds: 60,
			meetStreamJsonl: "",
			voiceConsentJsonl: "",
		}),
		openStatus: 200,
	},
];

const contractStates = {
	noContract: {
		tenants: [tenant],
		contracts: [] as TenantContract[],
		activeOpen: true,
		deliveryOpen: true,
	},
	active: {
		tenants: [tenant],
		contracts: [contractFor({ status: "active" })],
		activeOpen: true,
		deliveryOpen: true,
	},
	paymentFailed: {
		tenants: [tenant],
		contracts: [
			contractFor({
				status: "paymentFailed",
				stoppedAtIso: "2026-12-25T02:00:00.000Z",
			}),
		],
		activeOpen: false,
		deliveryOpen: true,
	},
	endedInDeletionWindow: {
		tenants: [tenant],
		contracts: [
			contractFor({
				status: "ended",
				deletionScheduledAtIso: "2027-03-25T00:00:00.000Z",
				stoppedAtIso: "2026-12-25T02:00:00.000Z",
			}),
		],
		activeOpen: false,
		deliveryOpen: true,
	},
	adminStopped: {
		tenants: [{ ...tenant, status: "stopped" as const }],
		contracts: [contractFor({ status: "active" })],
		activeOpen: false,
		deliveryOpen: false,
	},
};

const cases = botRoutes.flatMap((route) =>
	Object.entries(contractStates).map(([state, setup]) => ({
		route,
		state,
		open: route.kind === "delivery" ? setup.deliveryOpen : setup.activeOpen,
		setup,
	})),
);

describe("bot routes honour the tenant's contract and stop state", () => {
	it.each(cases)("$route.label with $state", async ({ route, open, setup }) => {
		const app = makeApp(
			{
				tenants: setup.tenants,
				meetings: [{ ...scheduledMeeting }, { ...runningMeeting }],
			},
			{ extra: extraWith(setup.contracts) },
		);
		const ids =
			route.prepare && open
				? await prepareUpload(app, route.prepare)
				: { uploadId: "unprepared-upload", etag: "unprepared-etag" };
		const response = await request(
			app,
			resolveRoute(route.path, ids),
			resolveRoute(route.init, ids),
		);
		if (!open) {
			expect(response.status).toBe(403);
			return;
		}
		expect(response.status).toBe(route.openStatus);
		if (route.openCode !== undefined)
			expect(((await response.json()) as { error: string }).error).toBe(
				route.openCode,
			);
	});
});

describe("bot routes refuse a meeting that belongs to another tenant", () => {
	it.each([
		{
			label: "PUT /api/bot/meetings/:id/status",
			path: "/api/bot/meetings/meeting-foreign-running/status?tenantSlug=kakuu",
			init: json({ status: "transcribing" }),
		},
		{
			label: "POST /api/bot/meetings/:id/recording/uploads",
			path: "/api/bot/meetings/meeting-foreign-running/recording/uploads?tenantSlug=kakuu",
			init: postJson({ sizeBytes: 3, contentType: "video/mp4" }),
		},
		{
			label:
				"PUT /api/bot/meetings/:id/recording/uploads/:uploadId/parts/:partNumber",
			path: "/api/bot/meetings/meeting-foreign-running/recording/uploads/upload-foreign/parts/1?tenantSlug=kakuu",
			init: deliveryBody("application/octet-stream", uploadPartBytes),
		},
		{
			label: "POST /api/bot/meetings/:id/recording/uploads/:uploadId/complete",
			path: "/api/bot/meetings/meeting-foreign-running/recording/uploads/upload-foreign/complete?tenantSlug=kakuu",
			init: postJson({ parts: [{ partNumber: 1, etag: "etag-1-3" }] }),
		},
		{
			label: "DELETE /api/bot/meetings/:id/recording/uploads/:uploadId",
			path: "/api/bot/meetings/meeting-foreign-running/recording/uploads/upload-foreign?tenantSlug=kakuu",
			init: deleteRequest,
		},
		{
			label: "PUT /api/bot/meetings/:id/thumbnail",
			path: "/api/bot/meetings/meeting-foreign-running/thumbnail?tenantSlug=kakuu",
			init: deliveryBody("image/jpeg", new Uint8Array([1, 2, 3])),
		},
		{
			label: "PUT /api/bot/meetings/:id/result",
			path: "/api/bot/meetings/meeting-foreign-running/result?tenantSlug=kakuu",
			init: json({
				exitCode: 0,
				admitted: true,
				durationSeconds: 60,
				meetStreamJsonl: "",
				voiceConsentJsonl: "",
			}),
		},
		{
			label: "POST /api/bot/meetings/:id/launch",
			path: "/api/bot/meetings/meeting-foreign-scheduled/launch?tenantSlug=kakuu",
			init: { method: "POST", headers: botAuthorization },
		},
	])(
		"$label answers 404 for the other tenant's meeting",
		async ({ path, init }) => {
			const app = makeApp(
				{
					tenants: [tenant, otherTenant],
					meetings: [
						{ ...scheduledMeeting },
						{ ...runningMeeting },
						{ ...foreignScheduledMeeting },
						{ ...foreignRunningMeeting },
					],
				},
				{ extra: extraWith([]) },
			);
			const response = await request(app, path, init);
			expect(response.status).toBe(404);
		},
	);
});

describe("bot upload routes require the bot token", () => {
	it.each([
		{
			label: "POST /api/bot/meetings/:id/recording/uploads",
			path: runningUploads,
			init: {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: "{}",
			} as RequestInit,
		},
		{
			label:
				"PUT /api/bot/meetings/:id/recording/uploads/:uploadId/parts/:partNumber",
			path: `${runningUploads}/upload-1/parts/1`,
			init: { method: "PUT", body: uploadPartBytes } as RequestInit,
		},
		{
			label: "POST /api/bot/meetings/:id/recording/uploads/:uploadId/complete",
			path: `${runningUploads}/upload-1/complete`,
			init: {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: "{}",
			} as RequestInit,
		},
		{
			label: "DELETE /api/bot/meetings/:id/recording/uploads/:uploadId",
			path: `${runningUploads}/upload-1`,
			init: { method: "DELETE" } as RequestInit,
		},
	])("$label answers 401 without the bot token", async ({ path, init }) => {
		const app = makeApp(
			{ tenants: [tenant], meetings: [{ ...runningMeeting }] },
			{ extra: extraWith([contractFor({ status: "active" })]) },
		);
		const response = await request(app, path, init);
		expect(response.status).toBe(401);
	});
});
