import { Hono } from "hono";
import {
	PERMISSION_KEYS,
	type PermissionKey,
	isPaidServicePermissionKey,
} from "../../../domain/entity/Permission";
import { OperatorErrorNotify } from "../../../domain/usecase/OperatorErrorNotify";
import { TenantAccessStopFind } from "../../../domain/usecase/TenantAccessStopFind";
import { createAdminRoutes } from "./adminRoutes";
import { createAuth, errorResponse } from "./auth";
import { createAuthRoutes } from "./authRoutes";
import { operatorProviderFailureReporter } from "./providerFailure";
import { createOperatorErrorHandler } from "./operatorErrorHandler";
import { createInvitationRoutes } from "./invitationRoutes";
import { createOrganizationRoutes } from "./organizationRoutes";
import { createRoleRoutes } from "./roleRoutes";
import { createTenantRoutes } from "./tenantRoutes";
import { createUserRoutes } from "./userRoutes";
import { createMeetingRoutes } from "./meetingRoutes";
import type { FacilitatorDeps } from "./restTypes";
import type { FacilitatorExtraDeps } from "./featureDeps";
import { mountFeatureRoutes } from "./featureRoutes";
import { registerTenantAccessGuards } from "./tenantAccessGuards";
import {
	createTenantAuditLogMiddleware,
	isTenantAuditExempt,
} from "./tenantAuditMiddleware";
import {
	createTenantAuditRecorder,
	tenantAuditEntry,
	type TenantAuditRecorder,
} from "./tenantAuditRecorder";
import { apiBasePath, ssoRoutePaths } from "../../../domain/usecase/apiPaths";

export type { FacilitatorDeps } from "./restTypes";
export type { FacilitatorExtraDeps } from "./featureDeps";

const ORIGIN_CHECK_EXEMPT_PATHS = [
	"/api/bot/",
	`${apiBasePath}${ssoRoutePaths.samlAcs}`,
	"/api/stripe/webhook",
];

export function createFacilitatorApp(
	deps: FacilitatorDeps,
	extra?: FacilitatorExtraDeps,
) {
	const app = new Hono();
	const auth = createAuth(deps);

	app.use("/api/*", async (context, next) => {
		if (
			["POST", "PUT", "PATCH", "DELETE"].includes(context.req.method) &&
			!ORIGIN_CHECK_EXEMPT_PATHS.some((prefix) =>
				context.req.path.startsWith(prefix),
			)
		) {
			const origin = context.req.header("origin");
			const requestOrigin = new URL(context.req.url).origin;
			if (origin && origin !== requestOrigin && origin !== "http://localhost") {
				return errorResponse(context, "originForbidden");
			}
		}
		await next();
	});
	if (extra) registerTenantAccessGuards(app, deps, extra, auth);
	const recordAudit: TenantAuditRecorder | undefined = extra
		? createTenantAuditRecorder({
				auditLogs: extra.audit.auditLogs,
				clock: deps.clock,
				newId: extra.audit.newId,
			})
		: undefined;
	if (extra && recordAudit)
		app.use(
			"/api/*",
			createTenantAuditLogMiddleware({
				authenticate: async (context) => {
					const current = await auth.authenticate(context);
					return current
						? { userId: current.user.id, tenantId: current.tenant.id }
						: null;
				},
				recordAudit: async (entry) => recordAudit(entry),
				reportUnmappedMutation: async ({ method, routePath }) =>
					OperatorErrorNotify(extra.operatorErrors, {
						method,
						routePath,
						error: new Error("tenantAuditUnmappedMutation"),
						occurredAtIso: deps.clock.nowIso(),
					}),
				isExempt: isTenantAuditExempt,
			}),
		);
	app.onError(
		createOperatorErrorHandler({
			clock: deps.clock,
			operator: extra?.operatorErrors ?? null,
		}),
	);

	app.route(
		"/api",
		createAuthRoutes({
			...deps,
			paidSignUpEnabled: extra?.paidSignUp != null,
			tenantAudit: recordAudit,
			reportProviderFailure: extra
				? operatorProviderFailureReporter(extra.operatorErrors, deps.clock)
				: undefined,
		}),
	);
	app.put("/api/me", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		const body: Record<string, unknown> = await context.req
			.json<Record<string, unknown>>()
			.catch(() => ({}) as Record<string, unknown>);
		const password = typeof body.password === "string" ? body.password : null;
		if (password !== null && password.length < 8)
			return errorResponse(context, "passwordTooShort", 422);
		if (password !== null) {
			const valid =
				current.user.passwordHash !== null &&
				typeof body.currentPassword === "string" &&
				(deps.verifyPassword
					? await deps.verifyPassword(
							body.currentPassword as string,
							current.user.passwordHash,
						)
					: false);
			if (!valid) return errorResponse(context, "invalidCredentials", 401);
		}
		if (password !== null && password.length < 8)
			return errorResponse(context, "passwordTooShort", 422);
		if (typeof body.name === "string") current.user.name = body.name;
		if (typeof body.email === "string") {
			const existing = await deps.users.findByTenantAndEmail(
				current.tenant.id,
				body.email,
			);
			if (existing && existing.id !== current.user.id)
				return errorResponse(context, "emailTaken", 409);
			current.user.email = body.email;
		}
		if (password !== null)
			current.user.passwordHash = await deps.hashPassword(password);
		await deps.users.save(current.user);
		if (password !== null)
			await auth.invalidateOtherSessions(
				current.user.id,
				current.session.tokenHash,
			);
		if (recordAudit)
			await recordAudit(
				tenantAuditEntry(context, {
					tenantId: current.tenant.id,
					userId: current.user.id,
					action: password !== null ? "passwordChange" : "profileUpdate",
					targetType: "user",
					targetId: current.user.id,
				}),
			);
		return context.json({ ok: true });
	});
	app.get("/api/me", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		const paidSignUpEnabled = extra?.paidSignUp != null;
		const permissions: PermissionKey[] = [];
		for (const key of PERMISSION_KEYS)
			if (
				(paidSignUpEnabled || !isPaidServicePermissionKey(key)) &&
				(await auth.permitted(current, key))
			)
				permissions.push(key);
		const contract =
			extra && paidSignUpEnabled
				? await extra.contracts.findByTenantId(current.tenant.id)
				: null;
		return context.json({
			id: current.user.id,
			name: current.user.name,
			email: current.user.email,
			tenantId: current.tenant.id,
			tenantName: current.tenant.companyName,
			tenantSlug: current.tenant.slug,
			isSuperAdmin: await auth.isSuperAdmin(current),
			permissions,
			...(paidSignUpEnabled
				? {
						paidSignUpEnabled: true,
						tenantAccessStop: TenantAccessStopFind(contract),
					}
				: {}),
		});
	});
	app.route("/api/users", createUserRoutes(deps, auth));
	app.route("/api/organizations", createOrganizationRoutes(deps, auth));
	app.route(
		"/api/roles",
		createRoleRoutes(deps, auth, extra?.paidSignUp != null),
	);
	app.route("/api/admin", createAdminRoutes(deps, auth));
	app.route("/api/invitations", createInvitationRoutes(deps, recordAudit));
	app.route("/api/tenant", createTenantRoutes(deps, auth));
	app.route("/api", createMeetingRoutes(deps, auth, extra));
	app.route("/api/:tenantSlug/settings/tenant", createTenantRoutes(deps, auth));
	if (extra) mountFeatureRoutes(app, deps, extra, auth);

	return app;
}
