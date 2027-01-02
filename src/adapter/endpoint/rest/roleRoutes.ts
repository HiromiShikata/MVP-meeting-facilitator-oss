import { Hono } from "hono";
import { RoleCreate } from "../../../domain/usecase/RoleCreate";
import { RoleDelete } from "../../../domain/usecase/RoleDelete";
import { RolePermissionUpdate } from "../../../domain/usecase/RolePermissionUpdate";
import { errorResponse, readJson } from "./auth";
import {
	PERMISSION_KEYS,
	type PermissionKey,
	isPaidServicePermissionKey,
} from "../../../domain/entity/Permission";
import { RoleReachAuthorize } from "../../../domain/usecase/GrantChangeAuthorize";
import { grantActorOf } from "./grantAuthorization";
import type { FacilitatorDeps } from "./restTypes";
export function createRoleRoutes(
	deps: FacilitatorDeps,
	auth: ReturnType<typeof import("./auth").createAuth>,
	paidSignUpEnabled: boolean,
) {
	const routes = new Hono();
	const allowed = (value: unknown): value is PermissionKey =>
		typeof value === "string" &&
		(
			[
				...PERMISSION_KEYS.filter(
					(key) => paidSignUpEnabled || !isPaidServicePermissionKey(key),
				),
				"inviteAndManageUsers",
				"manageOrganizations",
			] as string[]
		).includes(value);
	const guard = async (context: Parameters<typeof auth.requireAuth>[0]) => {
		const current = await auth.requireAuth(context);
		if (!current) return null;
		if (!(await auth.permitted(current, "manageRoles"))) {
			errorResponse(context, "forbidden");
			return null;
		}
		return current;
	};
	routes.get("/", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await auth.permitted(current, "manageRoles")))
			return errorResponse(context, "forbidden");
		return context.json({
			roles: await Promise.all(
				(await deps.roles.listByTenant(current.tenant.id)).map(
					async (role) => ({
						...role,
						memberCount: (
							await Promise.all(
								(
									await deps.users.listByTenant(current.tenant.id)
								).map(async (user) =>
									(
										await deps.grants.listByUser(user.id)
									).some((grant) => grant.roleId === role.id),
								),
							)
						).filter(Boolean).length,
					}),
				),
			),
		});
	});
	routes.get("/:id", async (context) => {
		const current = await auth.requireAuth(context);
		if (!current) return errorResponse(context, "invalidCredentials", 401);
		if (!(await auth.permitted(current, "manageRoles")))
			return errorResponse(context, "forbidden");
		const role = await deps.roles.findById(context.req.param("id"));
		if (!role || role.tenantId !== current.tenant.id)
			return errorResponse(context, "notFound", 404);
		const users = await deps.users.listByTenant(current.tenant.id);
		const grants = await Promise.all(
			users.map(async (user) => ({
				user,
				grants: await deps.grants.listByUser(user.id),
			})),
		);
		return context.json({
			role,
			users: grants
				.filter(({ grants: rows }) =>
					rows.some((grant) => grant.roleId === role.id),
				)
				.map(({ user }) => ({ id: user.id, name: user.name })),
		});
	});
	routes.post("/", async (context) => {
		const current = await guard(context);
		if (!current) return errorResponse(context, "forbidden");
		const body = await readJson(context);
		if (String(body.name ?? "") === "Owner")
			return errorResponse(context, "nameTaken", 409);
		const permissions =
			Array.isArray(body.permissions) && body.permissions.every(allowed)
				? body.permissions.map(String)
				: [];
		if (
			Array.isArray(body.permissions) &&
			body.permissions.some((value) => !allowed(value))
		)
			return errorResponse(context, "unknownPermission");
		const createReach = await RoleReachAuthorize({
			actor: await grantActorOf(deps, auth, current),
			roles: [{ fixed: null, permissions: permissions as PermissionKey[] }],
		});
		if (!createReach.ok) return errorResponse(context, "forbidden");
		const result = await RoleCreate(
			{ roles: deps.roles },
			{
				tenantId: current.tenant.id,
				name: String(body.name ?? ""),
				permissions,
			},
		);
		if (!result.ok)
			return errorResponse(
				context,
				result.reason === "nameDuplicated" ? "nameTaken" : result.reason,
			);
		const role = (await deps.roles.listByTenant(current.tenant.id)).find(
			(candidate) => candidate.name === String(body.name),
		);
		return context.json({ ...result, role }, 201);
	});
	routes.put("/:id", async (context) => {
		const current = await guard(context);
		if (!current) return errorResponse(context, "forbidden");
		const role = await deps.roles.findById(context.req.param("id"));
		if (!role || role.tenantId !== current.tenant.id)
			return errorResponse(context, "notFound", 404);
		if (role.fixed) return errorResponse(context, "fixedRole", 403);
		const body = await readJson(context);
		const permissions = Array.isArray(body.permissions) ? body.permissions : [];
		if (permissions.some((value) => !allowed(value)))
			return errorResponse(context, "unknownPermission");
		const submitted = permissions.map(String) as PermissionKey[];
		const retained = paidSignUpEnabled
			? []
			: role.permissions.filter(
					(key) => isPaidServicePermissionKey(key) && !submitted.includes(key),
				);
		const nextPermissions = [...submitted, ...retained];
		const editReach = await RoleReachAuthorize({
			actor: await grantActorOf(deps, auth, current),
			roles: [
				{ fixed: null, permissions: role.permissions },
				{ fixed: null, permissions: nextPermissions },
			],
		});
		if (!editReach.ok) return errorResponse(context, "forbidden");
		const result = await RolePermissionUpdate(
			{ roles: deps.roles },
			{
				tenantId: current.tenant.id,
				roleId: role.id,
				permissions: nextPermissions.map(String),
			},
		);
		if (!result.ok) return errorResponse(context, result.reason);
		const updated = await deps.roles.findById(role.id);
		if (updated && typeof body.name === "string") {
			updated.name = body.name;
			await deps.roles.save(updated);
		}
		return context.json({ ok: true });
	});
	routes.delete("/:id", async (context) => {
		const current = await guard(context);
		if (!current) return errorResponse(context, "forbidden");
		const role = await deps.roles.findById(context.req.param("id"));
		if (!role || role.tenantId !== current.tenant.id)
			return errorResponse(context, "notFound", 404);
		if (role.fixed) return errorResponse(context, "fixedRole", 403);
		const deleteReach = await RoleReachAuthorize({
			actor: await grantActorOf(deps, auth, current),
			roles: [role],
		});
		if (!deleteReach.ok) return errorResponse(context, "forbidden");
		const result = await RoleDelete(
			{ roles: deps.roles, grants: deps.grants },
			{ tenantId: current.tenant.id, roleId: role.id },
		);
		if (!result.ok) return errorResponse(context, result.reason);
		return context.body(null, 204);
	});
	return routes;
}
