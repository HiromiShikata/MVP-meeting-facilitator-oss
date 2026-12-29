import type { Context, Hono } from "hono";
import type { TenantContract } from "../../../domain/entity/TenantContract";
import { TenantAccessResolve } from "../../../domain/usecase/TenantAccessResolve";
import { TenantMeetingAdmissionJudge } from "../../../domain/usecase/TenantMeetingAdmissionJudge";
import { TenantUsageAdd } from "../../../domain/usecase/TenantUsageAdd";
import { botTokenMatches, errorResponse, type createAuth } from "./auth";
import type { FacilitatorDeps } from "./restTypes";
import type { FacilitatorExtraDeps } from "./featureDeps";

const ALWAYS_ALLOWED_PREFIXES = [
	"/api/auth/config",
	"/api/plan",
	"/api/me",
	"/api/logout",
	"/api/terms",
];
const BILLING_OR_EXPORT_PREFIXES = ["/api/billing", "/api/tenant/data-exports"];

const isUnder = (path: string, prefixes: string[]) =>
	prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));

const stoppedReasonCode = (contract: TenantContract) => {
	switch (contract.status) {
		case "awaitingPayment":
			return "tenantAwaitingPayment";
		case "paymentFailed":
			return "tenantPaymentFailed";
		case "ended":
			return "tenantEnded";
		case "active":
		case "cancelScheduled":
			throw new Error("tenantAccessStoppedWithoutStoppedStatus");
	}
};

export function registerTenantAccessGuards(
	app: Hono,
	deps: FacilitatorDeps,
	extra: FacilitatorExtraDeps,
	auth: ReturnType<typeof createAuth>,
) {
	const contracts = extra.contracts;
	const plans = extra.plans;
	const usages = extra.usages;
	const meetingMinuteReservations = extra.meetingMinuteReservations;

	app.use("/api/*", async (context, next) => {
		const path = context.req.path;
		if (isUnder(path, ALWAYS_ALLOWED_PREFIXES)) return next();
		const current = await auth.authenticate(context);
		if (!current) return next();
		const contract = await contracts.findByTenantId(current.tenant.id);
		const access = TenantAccessResolve({
			contract,
			nowIso: deps.clock.nowIso(),
		});
		const allowed = isUnder(path, BILLING_OR_EXPORT_PREFIXES)
			? access.billingAndExport
			: access.meetingsAndBots;
		if (allowed) return next();
		if (!contract) throw new Error("tenantAccessDeniedWithoutContract");
		return errorResponse(context, stoppedReasonCode(contract), 403);
	});

	const refuseWhenMeetingsStopped = async (
		context: Context,
		tenantSlug: string,
	) => {
		const tenant = await deps.tenants.findBySlug(tenantSlug);
		if (!tenant) return null;
		const contract = await contracts.findByTenantId(tenant.id);
		if (
			TenantAccessResolve({ contract, nowIso: deps.clock.nowIso() })
				.meetingsAndBots
		)
			return null;
		if (!contract) throw new Error("tenantAccessDeniedWithoutContract");
		return errorResponse(context, stoppedReasonCode(contract), 403);
	};

	app.use("/api/bot/invitations/*", async (context, next) => {
		if (!botTokenMatches(deps.botApiToken, context.req.header("authorization")))
			return next();
		const body = await context.req
			.json<Record<string, unknown>>()
			.catch(() => ({}) as Record<string, unknown>);
		const refusal = await refuseWhenMeetingsStopped(
			context,
			typeof body.tenantSlug === "string" ? body.tenantSlug : "",
		);
		return refusal ?? next();
	});

	app.use("/api/bot/meetings/due", async (context, next) => {
		if (!botTokenMatches(deps.botApiToken, context.req.header("authorization")))
			return next();
		const refusal = await refuseWhenMeetingsStopped(
			context,
			context.req.query("tenantSlug") ?? "",
		);
		return refusal ?? next();
	});

	app.use("/api/bot/meetings/:id/launch", async (context, next) => {
		if (!botTokenMatches(deps.botApiToken, context.req.header("authorization")))
			return next();
		const meeting = await deps.meetings.findById(context.req.param("id"));
		if (!meeting) return next();
		const contract = await contracts.findByTenantId(meeting.tenantId);
		const plan = contract
			? (plans.find((candidate) => candidate.id === contract.planId) ?? null)
			: null;
		const usageRows =
			contract?.currentPeriodStartIso === null ||
			contract?.currentPeriodStartIso === undefined
				? []
				: await usages.listByPeriod(
						contract.tenantId,
						contract.currentPeriodStartIso,
					);
		const admission = TenantMeetingAdmissionJudge({
			contract,
			plan,
			usages: usageRows,
			nowIso: deps.clock.nowIso(),
		});
		if (!admission.admitted)
			return errorResponse(context, admission.reason, 403);
		return next();
	});

	app.use("/api/bot/meetings/:id/result", async (context, next) => {
		if (!botTokenMatches(deps.botApiToken, context.req.header("authorization")))
			return next();
		const body = await context.req
			.json<Record<string, unknown>>()
			.catch(() => ({}) as Record<string, unknown>);
		await next();
		if (!context.res.ok) return;
		const meeting = await deps.meetings.findById(context.req.param("id"));
		if (meeting && typeof body.durationSeconds === "number")
			await TenantUsageAdd(
				{ usages },
				{
					contract: await contracts.findByTenantId(meeting.tenantId),
					meetingId: meeting.id,
					botSessionSeconds: [Math.max(0, body.durationSeconds)],
				},
			);
		await meetingMinuteReservations.release(context.req.param("id"));
	});

	app.use("/api/meetings/:id/records", async (context, next) => {
		await next();
		if (context.req.method === "DELETE" && context.res.ok)
			await meetingMinuteReservations.release(context.req.param("id"));
	});
}
