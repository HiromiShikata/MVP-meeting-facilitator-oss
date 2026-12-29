import { describe, expect, it } from "vitest";
import type { Plan } from "../../../domain/entity/Plan";
import type { TenantContract } from "../../../domain/entity/TenantContract";
import type { TenantUsage } from "../../../domain/entity/TenantUsage";
import {
	InMemoryTenantContractRepository,
	InMemoryTenantUsageRepository,
} from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import type { FacilitatorExtraDeps } from "./featureDeps";
import {
	json,
	login,
	makeApp,
	request,
	tenant,
	inMemoryAuditDeps,
} from "./testApp";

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

const usageRepositoryWith = (usages: TenantUsage[]) => {
	const repository = new InMemoryTenantUsageRepository();
	repository.rows.push(...usages);
	return repository;
};

const extraWith = (
	contracts: TenantContract[],
	options: { usages?: TenantUsage[] } = {},
): FacilitatorExtraDeps =>
	({
		identity: {},
		accountSecurity: {},
		audit: inMemoryAuditDeps(),
		operatorErrors: {},
		paidSignUp: null,
		contracts: new InMemoryTenantContractRepository(contracts),
		usages: usageRepositoryWith(options.usages ?? []),
		plans: [standardPlan],
	}) as never;

const stoppedCodes = [
	"tenantAwaitingPayment",
	"tenantPaymentFailed",
	"tenantEnded",
];

describe("tenant access guard", () => {
	it.each([
		{
			label: "no contract row (a tenant made by SuperAdmin) keeps working",
			contracts: [] as TenantContract[],
			usersStatus: 200,
		},
		{
			label: "active contract keeps working",
			contracts: [contractFor({ status: "active" })],
			usersStatus: 200,
		},
		{
			label: "awaitingPayment stops meetings with a reason code",
			contracts: [contractFor({ status: "awaitingPayment" })],
			usersStatus: 403,
			usersCode: "tenantAwaitingPayment",
		},
		{
			label: "paymentFailed stops meetings with a reason code",
			contracts: [contractFor({ status: "paymentFailed" })],
			usersStatus: 403,
			usersCode: "tenantPaymentFailed",
		},
		{
			label: "ended inside the 90 day window stops meetings",
			contracts: [
				contractFor({
					status: "ended",
					deletionScheduledAtIso: "2027-03-25T00:00:00.000Z",
				}),
			],
			usersStatus: 403,
			usersCode: "tenantEnded",
		},
	])("$label", async ({ contracts, usersStatus, usersCode }) => {
		const app = makeApp({}, { extra: extraWith(contracts) });
		const { cookie } = await login(app);
		const users = await request(app, "/api/users", {
			headers: { cookie },
		});
		expect(users.status).toBe(usersStatus);
		if (usersCode) {
			expect((await json(users)).error.code).toBe(usersCode);
		}
	});

	it.each([
		{
			label: "awaitingPayment still reaches /api/me",
			status: "awaitingPayment" as const,
			deletionScheduledAtIso: null,
			path: "/api/me",
			blocked: false,
		},
		{
			label: "awaitingPayment still reaches billing",
			status: "awaitingPayment" as const,
			deletionScheduledAtIso: null,
			path: "/api/billing",
			blocked: false,
		},
		{
			label: "ended inside the 90 day window still reaches billing",
			status: "ended" as const,
			deletionScheduledAtIso: "2027-03-25T00:00:00.000Z",
			path: "/api/billing",
			blocked: false,
		},
		{
			label: "ended after the 90 day window cannot reach billing",
			status: "ended" as const,
			deletionScheduledAtIso: "2026-12-01T00:00:00.000Z",
			path: "/api/billing",
			blocked: true,
		},
	])("$label", async ({ status, deletionScheduledAtIso, path, blocked }) => {
		const app = makeApp(
			{},
			{
				extra: extraWith([contractFor({ status, deletionScheduledAtIso })]),
			},
		);
		const { cookie } = await login(app);
		const response = await request(app, path, { headers: { cookie } });
		const body = response.status === 403 ? await json(response) : null;
		const blockedByGuard =
			response.status === 403 &&
			stoppedCodes.includes(body?.error?.code as string);
		expect(blockedByGuard).toBe(blocked);
	});
});

describe("bot launch admission", () => {
	const meeting = {
		id: "meeting-1",
		tenantId: tenant.id,
		organizationId: "organization-root",
		calendarEventId: "event-1",
		title: "meeting",
		startsAt: "2026-12-25T01:00:00.000Z",
		endsAt: "2026-12-25T02:00:00.000Z",
		meetUrl: "https://meet.example.test/abc",
		status: "scheduled",
		facilitatorId: null,
	};
	const botHeaders = { authorization: "Bearer test-bot-token" };
	const usedInPeriod = (usedMinutes: number): TenantUsage => ({
		tenantId: tenant.id,
		periodStartIso: "2026-12-01T00:00:00.000Z",
		meetingId: "meeting-before",
		usedMinutes,
	});

	it.each([
		{
			label: "refuses the bot when the included minutes are used up",
			contract: contractFor({ status: "active" }),
			usages: [usedInPeriod(60)],
			status: 403,
			code: "includedMeetingMinutesReached",
		},
		{
			label: "refuses the bot when access is stopped",
			contract: contractFor({ status: "paymentFailed" }),
			usages: [],
			status: 403,
			code: "accessStopped",
		},
	])("$label", async ({ contract, usages, status, code }) => {
		const app = makeApp(
			{ meetings: [meeting] },
			{ extra: extraWith([contract], { usages }) },
		);
		const response = await request(app, "/api/bot/meetings/meeting-1/launch", {
			headers: botHeaders,
		});
		expect(response.status).toBe(status);
		expect((await json(response)).error.code).toBe(code);
	});

	it("lets the bot in while minutes remain", async () => {
		const app = makeApp(
			{ meetings: [meeting] },
			{
				extra: extraWith([contractFor({ status: "active" })], {
					usages: [usedInPeriod(59)],
				}),
			},
		);
		const response = await request(app, "/api/bot/meetings/meeting-1/launch", {
			headers: botHeaders,
		});
		expect(response.status).not.toBe(403);
	});
});

describe("stopped tenant reaches the routes it needs and no paid service", () => {
	const stoppedMeeting = {
		id: "meeting-1",
		tenantId: tenant.id,
		organizationId: "organization-root",
		calendarEventId: "event-1",
		title: "meeting",
		startsAt: "2026-12-25T01:00:00.000Z",
		endsAt: "2026-12-25T02:00:00.000Z",
		meetUrl: "https://meet.example.test/abc",
		status: "scheduled",
		facilitatorId: null,
	};
	const stoppedStates = [
		{
			label: "awaitingPayment",
			contract: contractFor({ status: "awaitingPayment" }),
		},
		{
			label: "paymentFailed",
			contract: contractFor({ status: "paymentFailed" }),
		},
		{
			label: "ended inside the 90 day window",
			contract: contractFor({
				status: "ended",
				deletionScheduledAtIso: "2027-03-25T00:00:00.000Z",
			}),
		},
	];
	const routes = [
		{
			label: "auth config",
			method: "GET",
			path: "/api/auth/config",
			signedIn: true,
			reachable: true,
		},
		{
			label: "auth config signed out",
			method: "GET",
			path: "/api/auth/config",
			signedIn: false,
			reachable: true,
		},
		{
			label: "sign-out",
			method: "POST",
			path: "/api/logout",
			signedIn: true,
			reachable: true,
		},
		{
			label: "own account",
			method: "GET",
			path: "/api/me",
			signedIn: true,
			reachable: true,
		},
		{
			label: "own account update",
			method: "PUT",
			path: "/api/me",
			signedIn: true,
			reachable: true,
		},
		{
			label: "two-factor status",
			method: "GET",
			path: "/api/me/two-factor",
			signedIn: true,
			reachable: true,
		},
		{
			label: "two-factor setup",
			method: "POST",
			path: "/api/me/two-factor/setup",
			signedIn: true,
			reachable: true,
		},
		{
			label: "billing",
			method: "GET",
			path: "/api/billing",
			signedIn: true,
			reachable: true,
		},
		{
			label: "data export list",
			method: "GET",
			path: "/api/tenant/data-exports",
			signedIn: true,
			reachable: true,
		},
		{
			label: "terms",
			method: "GET",
			path: "/api/terms/current",
			signedIn: true,
			reachable: true,
		},
		{
			label: "plan catalogue",
			method: "GET",
			path: "/api/plan",
			signedIn: true,
			reachable: true,
		},
		{
			label: "meetings",
			method: "GET",
			path: "/api/meetings",
			signedIn: true,
			reachable: false,
		},
		{
			label: "facilitators",
			method: "GET",
			path: "/api/facilitators",
			signedIn: true,
			reachable: false,
		},
		{
			label: "recording",
			method: "GET",
			path: "/api/meetings/meeting-1/recording",
			signedIn: true,
			reachable: false,
		},
		{
			label: "bot launch",
			method: "GET",
			path: "/api/bot/meetings/meeting-1/launch",
			signedIn: false,
			reachable: false,
		},
	];
	const stoppedCodes = [
		"tenantAwaitingPayment",
		"tenantPaymentFailed",
		"tenantEnded",
		"accessStopped",
	];

	it.each(
		stoppedStates.flatMap((state) =>
			routes.map((route) => ({ ...route, state })),
		),
	)(
		"$state.label: $method $path signedIn=$signedIn reachable=$reachable ($label)",
		async ({ state, method, path, signedIn, reachable }) => {
			const app = makeApp(
				{ meetings: [stoppedMeeting] },
				{ extra: extraWith([state.contract]) },
			);
			const headers: Record<string, string> = {
				...(path.startsWith("/api/bot/")
					? { authorization: "Bearer test-bot-token" }
					: {}),
			};
			if (signedIn) {
				const { cookie } = await login(app);
				headers.cookie = cookie;
			}
			const response = await request(app, path, {
				method,
				headers,
			});
			const code =
				response.status === 403 ? (await json(response)).error?.code : null;
			const blocked = response.status === 403 && stoppedCodes.includes(code);
			expect(blocked).toBe(!reachable);
			if (path === "/api/auth/config") expect(response.status).toBe(200);
		},
	);
});
