import { Hono } from "hono";
import { UserInvitationAccept } from "../../../domain/usecase/UserInvitationAccept";
import { errorResponse, readJson } from "./auth";
import type { FacilitatorDeps } from "./restTypes";
import {
	tenantAuditEntry,
	type TenantAuditRecorder,
} from "./tenantAuditRecorder";
export function createInvitationRoutes(
	deps: FacilitatorDeps,
	tenantAudit?: TenantAuditRecorder,
) {
	const routes = new Hono();
	routes.get("/:token", async (context) => {
		const token = context.req.param("token");
		const invitation = await deps.invitations.findByTokenHash(
			await deps.hashToken(token),
		);
		if (
			!invitation ||
			invitation.expiresAtIso < deps.clock.nowIso() ||
			invitation.acceptedAtIso
		)
			return errorResponse(context, "invalidInvitation", 404);
		const tenant = await deps.tenants
			.list()
			.then((rows) => rows.find((row) => row.id === invitation.tenantId));
		const user = await deps.users.findByTenantAndEmail(
			invitation.tenantId,
			invitation.email,
		);
		return context.json({
			name: user?.name ?? "",
			email: invitation.email,
			tenantName: tenant?.companyName ?? "",
		});
	});
	routes.post("/accept", async (context) => {
		const body = await readJson(context);
		const result = await UserInvitationAccept(
			{
				invitations: deps.invitations,
				users: deps.users,
				hashToken: deps.hashToken,
				clock: deps.clock,
				hashPassword: deps.hashPassword,
				grants: deps.grants,
			},
			{
				invitationToken: String(body.invitationToken ?? ""),
				password: String(body.password ?? ""),
			},
		);
		if (!result.ok && result.reason === "invitationExpired")
			return errorResponse(context, "invalidInvitation", 404);
		if (!result.ok) return errorResponse(context, result.reason);
		if (tenantAudit) {
			const user = await deps.users.findById(result.userId);
			if (user === null) throw new Error("invitationAcceptUserMissing");
			await tenantAudit(
				tenantAuditEntry(context, {
					tenantId: user.tenantId,
					userId: user.id,
					action: "invitationAccept",
					targetType: "invitation",
					targetId: null,
				}),
			);
		}
		return context.json({ ok: true as const, userId: result.userId }, 201);
	});
	return routes;
}
