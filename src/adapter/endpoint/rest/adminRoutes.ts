import { Hono } from "hono";
import { TenantCreate } from "../../../domain/usecase/TenantCreate";
import { TenantStop } from "../../../domain/usecase/TenantStop";
import { UserInvite } from "../../../domain/usecase/UserInvite";
import { errorResponse, readJson } from "./auth";
import type { FacilitatorDeps } from "./restTypes";
export function createAdminRoutes(
	deps: FacilitatorDeps,
	auth: ReturnType<typeof import("./auth").createAuth>,
) {
	const routes = new Hono();
	const guard = async (context: Parameters<typeof auth.requireAuth>[0]) => {
		const current = await auth.authenticate(context);
		if (!current) return null;
		if (!(await auth.isSuperAdmin(current))) return false;
		return current;
	};
	const guardResponse = (
		context: Parameters<typeof auth.requireAuth>[0],
		current: Awaited<ReturnType<typeof auth.authenticate>> | false | null,
	) =>
		current === null
			? errorResponse(context, "invalidCredentials", 401)
			: errorResponse(context, "forbidden");
	const ownerOnly = async (
		current: Awaited<ReturnType<typeof auth.authenticate>>,
	) => {
		if (!current) return false;
		const roles = await deps.roles.listByTenant(current.tenant.id);
		const grants = await deps.grants.listByUser(current.user.id);
		return (
			grants.some((grant) =>
				roles.some(
					(role) => role.id === grant.roleId && role.fixed === "owner",
				),
			) &&
			!grants.some((grant) =>
				roles.some(
					(role) => role.id === grant.roleId && role.fixed === "superAdmin",
				),
			)
		);
	};
	routes.get("/tenants", async (context) => {
		const current = await guard(context);
		if (!current) return guardResponse(context, current);
		if (await ownerOnly(current)) return errorResponse(context, "forbidden");
		return context.json({ tenants: await deps.tenants.list() });
	});
	routes.post("/tenants", async (context) => {
		const current = await guard(context);
		if (!current) return guardResponse(context, current);
		if (await ownerOnly(current)) return errorResponse(context, "forbidden");
		if (!deps.meetingBotAddress) throw new Error("MEETING_BOT_ADDRESS");
		const body = await readJson(context);
		const slug = String(body.slug ?? "");
		if (!/^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/.test(slug))
			return errorResponse(context, "invalidSlug", 422);
		if (await deps.tenants.findBySlug(slug))
			return errorResponse(context, "slugTaken", 409);
		const result = await TenantCreate(
			{
				tenants: deps.tenants,
				roles: deps.roles,
				organizations: deps.organizations,
				facilitators: deps.facilitators,
				clock: deps.clock,
				newTenantId: () => crypto.randomUUID(),
			},
			{
				slug,
				companyName: String(body.companyName ?? ""),
				ownerEmail: typeof body.ownerEmail === "string" ? body.ownerEmail : "",
				botAddress: deps.meetingBotAddress,
			},
		);
		if (!result.ok) return errorResponse(context, result.reason);
		const tenant = await deps.tenants.findBySlug(slug);
		let invitationPath = `/invitations/${crypto.randomUUID()}`;
		if (tenant && typeof body.ownerEmail === "string") {
			const invitation = await UserInvite(
				{
					users: deps.users,
					invitations: deps.invitations,
					organizations: deps.organizations,
					clock: deps.clock,
					newInvitationToken: deps.newInvitationToken,
					hashToken: deps.hashToken,
				},
				{
					tenantId: tenant.id,
					email: body.ownerEmail,
					name: String(body.ownerName ?? ""),
					organizationId: null,
					roleIds: (await deps.roles.listByTenant(tenant.id))
						.filter((role) => role.fixed === "owner")
						.map((role) => role.id),
					expiresInHours: 24,
				},
			);
			if (invitation.ok)
				invitationPath = `/invitations/${invitation.invitationToken}`;
		}
		return context.json({ ...result, invitationPath }, 201);
	});
	routes.get("/tenants/:slug", async (context) => {
		const current = await guard(context);
		if (!current) return guardResponse(context, current);
		const tenant = await deps.tenants.findBySlug(context.req.param("slug"));
		if (!tenant) return errorResponse(context, "notFound", 404);
		const users = await deps.users.listByTenant(tenant.id);
		const roles = await deps.roles.listByTenant(tenant.id);
		const ownerRole = roles.find((role) => role.fixed === "owner");
		const ownerUser = users.find((_user) => ownerRole && false);
		const grants = await Promise.all(
			users.map(async (user) => ({
				user,
				grants: await deps.grants.listByUser(user.id),
			})),
		);
		const owner =
			grants.find(({ grants: rows }) =>
				rows.some((grant) => grant.roleId === ownerRole?.id),
			)?.user ?? ownerUser;
		return context.json({
			...tenant,
			ownerName: owner?.name ?? null,
			owners: users
				.filter((user) =>
					grants.some(
						({ user: candidate, grants: rows }) =>
							candidate.id === user.id &&
							rows.some((grant) => grant.roleId === ownerRole?.id),
					),
				)
				.map((user) => ({ id: user.id, name: user.name, email: user.email })),
			users: users.map((user) => ({
				id: user.id,
				tenantId: user.tenantId,
				name: user.name,
				email: user.email,
				organizationId: user.organizationId,
				status: user.status,
			})),
			facilitators: deps.facilitators
				? await deps.facilitators.listByTenant(tenant.id)
				: [],
		});
	});
	routes.put("/tenants/:slug", async (context) => {
		const current = await guard(context);
		if (!current) return guardResponse(context, current);
		const tenant = await deps.tenants.findBySlug(context.req.param("slug"));
		if (!tenant) return errorResponse(context, "notFound", 404);
		const body = await readJson(context);
		if (typeof body.slug === "string" && body.slug !== tenant.slug) {
			if (!/^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/.test(body.slug))
				return errorResponse(context, "invalidSlug", 422);
			if (await deps.tenants.findBySlug(body.slug))
				return errorResponse(context, "slugTaken", 409);
			tenant.slug = body.slug;
		}
		if ((await ownerOnly(current)) && typeof body.ownerUserId !== "string")
			return errorResponse(context, "forbidden");
		if (typeof body.companyName === "string")
			tenant.companyName = body.companyName;
		await deps.tenants.save(tenant);
		if (typeof body.ownerUserId === "string") {
			const owner = (await deps.users.listByTenant(tenant.id)).find(
				(user) => user.id === body.ownerUserId,
			);
			if (!owner) return errorResponse(context, "notFound", 404);
			const ownerRole = (await deps.roles.listByTenant(tenant.id)).find(
				(role) => role.fixed === "owner",
			);
			if (!ownerRole) return errorResponse(context, "notFound", 404);
			const users = await deps.users.listByTenant(tenant.id);
			await Promise.all(
				users.map(async (user) => {
					const grants = await deps.grants.listByUser(user.id);
					if (user.id === owner.id) {
						if (!grants.some((grant) => grant.roleId === ownerRole.id)) {
							grants.push({
								userId: user.id,
								roleId: ownerRole.id,
								viewableOrganizationIds: [],
								includeChildren: true,
							});
						}
					} else {
						const withoutOwner = grants.filter(
							(grant) => grant.roleId !== ownerRole.id,
						);
						grants.splice(0, grants.length, ...withoutOwner);
					}
					await deps.grants.replaceByUser(user.id, grants);
				}),
			);
		}
		return context.json({ ok: true });
	});
	routes.put("/tenants/:slug/status", async (context) => {
		const current = await guard(context);
		if (!current) return guardResponse(context, current);
		if (await ownerOnly(current)) return errorResponse(context, "forbidden");
		const tenant = await deps.tenants.findBySlug(context.req.param("slug"));
		if (!tenant) return errorResponse(context, "notFound", 404);
		if (tenant.id === current.tenant.id)
			return errorResponse(context, "ownTenant", 409);
		const result = await TenantStop(
			{ tenants: deps.tenants, clock: deps.clock },
			{ tenantId: tenant.id },
		);
		if (!result.ok) return errorResponse(context, result.reason, 404);
		return context.json(result);
	});
	return routes;
}
