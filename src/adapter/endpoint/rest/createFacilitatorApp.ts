import { Hono } from "hono";
import { createAdminRoutes } from "./adminRoutes";
import { createAuth, errorResponse } from "./auth";
import { createAuthRoutes } from "./authRoutes";
import { createInvitationRoutes } from "./invitationRoutes";
import { createOrganizationRoutes } from "./organizationRoutes";
import { createRoleRoutes } from "./roleRoutes";
import { createTenantRoutes } from "./tenantRoutes";
import { createUserRoutes } from "./userRoutes";
import { createMeetingRoutes } from "./meetingRoutes";
import type { FacilitatorDeps } from "./restTypes";

export type { FacilitatorDeps } from "./restTypes";

export function createFacilitatorApp(deps: FacilitatorDeps) {
	const app = new Hono();
	const auth = createAuth(deps);

	app.use("/api/*", async (context, next) => {
		if (
			["POST", "PUT", "PATCH", "DELETE"].includes(context.req.method) &&
			!context.req.path.startsWith("/api/bot/")
		) {
			const origin = context.req.header("origin");
			const requestOrigin = new URL(context.req.url).origin;
			if (origin && origin !== requestOrigin && origin !== "http://localhost") {
				return errorResponse(context, "originForbidden");
			}
		}
		await next();
	});

	app.route("/api", createAuthRoutes(deps));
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
		return context.json({ ok: true });
	});
	app.get("/api/me", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		return context.json({
			id: current.user.id,
			name: current.user.name,
			email: current.user.email,
			tenantId: current.tenant.id,
			tenantName: current.tenant.companyName,
			tenantSlug: current.tenant.slug,
			isSuperAdmin: await auth.isSuperAdmin(current),
		});
	});
	app.route("/api/users", createUserRoutes(deps, auth));
	app.route("/api/organizations", createOrganizationRoutes(deps, auth));
	app.route("/api/roles", createRoleRoutes(deps, auth));
	app.route("/api/admin", createAdminRoutes(deps, auth));
	app.route("/api/invitations", createInvitationRoutes(deps));
	app.route("/api/tenant", createTenantRoutes(deps, auth));
	app.route("/api", createMeetingRoutes(deps, auth));
	app.route("/api/:tenantSlug/settings/tenant", createTenantRoutes(deps, auth));

	return app;
}
