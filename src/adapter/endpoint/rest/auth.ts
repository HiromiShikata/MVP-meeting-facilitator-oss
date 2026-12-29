import type { Context } from "hono";
import type { PermissionKey } from "../../../domain/entity/Permission";
import { resolveUserRoleOrganizationVisibility } from "../../../domain/usecase/UserRoleOrganizationVisibility";
import type { FacilitatorDeps, ErrorCode, PublicUser } from "./restTypes";
import { ERROR_STATUS } from "./restTypes";

type RestContext = Context;

export function errorResponse(
	context: RestContext,
	code: ErrorCode,
	status = ERROR_STATUS[code] ?? 400,
) {
	return context.json({ error: { code } }, status);
}

export function publicUser(user: PublicUser): PublicUser {
	return {
		id: user.id,
		tenantId: user.tenantId,
		name: user.name,
		email: user.email,
		organizationId: user.organizationId,
		status: user.status,
	};
}

export function readCookieToken(context: RestContext): string | null {
	const cookie = context.req.header("cookie") ?? "";
	const match = cookie.match(/(?:^|;\s*)facilitator_session=([^;]+)/);
	return match?.[1] ?? null;
}

export function botTokenMatches(
	expected: string | null,
	authorization: string | undefined,
): boolean {
	if (
		expected === null ||
		authorization === undefined ||
		!authorization.startsWith("Bearer ")
	)
		return false;
	const supplied = authorization.slice(7);
	const encoder = new TextEncoder();
	const expectedBytes = encoder.encode(expected);
	const suppliedBytes = encoder.encode(supplied);
	let difference = expectedBytes.length ^ suppliedBytes.length;
	const length = Math.max(expectedBytes.length, suppliedBytes.length);
	for (let index = 0; index < length; index += 1)
		difference |= (expectedBytes[index] ?? 0) ^ (suppliedBytes[index] ?? 0);
	return difference === 0;
}

export async function readJson(
	context: RestContext,
): Promise<Record<string, unknown>> {
	try {
		return await context.req.json<Record<string, unknown>>();
	} catch {
		return {};
	}
}

export function createAuth(deps: FacilitatorDeps) {
	async function authenticate(context: RestContext) {
		const token = readCookieToken(context);
		if (!token) return null;

		const session = await deps.sessions.findByTokenHash(
			await deps.hashToken(token),
		);
		if (!session || session.expiresAtIso <= deps.clock.nowIso()) return null;

		const user = await deps.users.findById(session.userId);
		if (!user || user.tenantId !== session.tenantId) return null;

		const tenant =
			(await deps.tenants.list()).find((row) => row.id === session.tenantId) ??
			null;
		if (!tenant || user.status === "suspended" || tenant.status === "stopped")
			return null;
		return { user, session, tenant };
	}

	async function requireAuth(context: RestContext) {
		const current = await authenticate(context);
		if (!current) {
			errorResponse(context, "invalidCredentials", 401);
			return null;
		}
		return current;
	}

	async function permitted(
		current: Awaited<ReturnType<typeof authenticate>>,
		permission: PermissionKey,
	) {
		if (!current) return false;
		if (
			current.user.status === "suspended" ||
			current.tenant.status === "stopped"
		)
			return false;
		const fixedRoles = await deps.roles.listByTenant(current.tenant.id);
		if (
			(await deps.grants.listByUser(current.user.id)).some((grant) =>
				fixedRoles.some(
					(role) =>
						role.id === grant.roleId &&
						(role.fixed === "owner" || role.fixed === "superAdmin"),
				),
			)
		)
			return true;
		const grants = await deps.grants.listByUser(current.user.id);
		const roles = await deps.roles.listByTenant(current.tenant.id);
		return grants.some((grant) =>
			roles.some(
				(role) =>
					role.id === grant.roleId &&
					(role.permissions.includes(permission) ||
						(permission === "inviteAndManageUsers" &&
							role.permissions.includes("manageOrganizationsAndUsers")) ||
						(permission === "manageOrganizations" &&
							role.permissions.includes("manageOrganizationsAndUsers"))),
			),
		);
	}
	async function permittedForOrganization(
		current: Awaited<ReturnType<typeof authenticate>>,
		permission: PermissionKey,
		organizationId: string | null,
	) {
		if (!(await permitted(current, permission))) return false;
		if (!current || organizationId === null) return true;
		const organizationIds = await permittedOrganizationIds(current, permission);
		return organizationIds === null || organizationIds.includes(organizationId);
	}

	async function permittedOrganizationIds(
		current: Awaited<ReturnType<typeof authenticate>>,
		permission: PermissionKey,
	): Promise<string[] | null> {
		if (!(await permitted(current, permission)) || !current) return [];
		const roles = await deps.roles.listByTenant(current.tenant.id);
		const grants = await deps.grants.listByUser(current.user.id);
		if (
			grants.some((grant) =>
				roles.some(
					(role) =>
						role.id === grant.roleId &&
						(role.fixed === "owner" || role.fixed === "superAdmin"),
				),
			)
		)
			return null;
		const permissionGrants = grants.filter((grant) => {
			const role = roles.find((candidate) => candidate.id === grant.roleId);
			return (
				role?.permissions.includes(permission) ||
				(permission === "inviteAndManageUsers" &&
					role?.permissions.includes("manageOrganizationsAndUsers"))
			);
		});
		const organizations = await deps.organizations.listByTenant(
			current.tenant.id,
		);
		const rootOrganizationIds = new Set(
			organizations
				.filter((organization) => organization.parentId === null)
				.map((organization) => organization.id),
		);
		if (
			permissionGrants.some(
				(grant) =>
					grant.includeChildren &&
					grant.viewableOrganizationIds?.some((organizationId) =>
						rootOrganizationIds.has(organizationId),
					),
			)
		)
			return null;
		const organizationGrants = new Map<string, boolean>();
		for (const grant of permissionGrants)
			for (const organizationId of grant.viewableOrganizationIds)
				organizationGrants.set(organizationId, grant.includeChildren);
		return resolveUserRoleOrganizationVisibility(
			[],
			[...organizationGrants].map(([organizationId, includeChildren]) => ({
				organizationId,
				includeChildren,
			})),
			organizations,
		);
	}

	async function isSuperAdmin(
		current: Awaited<ReturnType<typeof authenticate>>,
	) {
		if (!current) return false;
		const roles = await deps.roles.listByTenant(current.tenant.id);
		const grants = await deps.grants.listByUser(current.user.id);
		return grants.some((grant) =>
			roles.some(
				(role) => role.id === grant.roleId && role.fixed === "superAdmin",
			),
		);
	}

	async function invalidateOtherSessions(
		userId: string,
		currentTokenHash: string,
	) {
		await deps.sessions.deleteOtherByUserId(userId, currentTokenHash);
	}

	return {
		authenticate,
		requireAuth,
		permitted,
		permittedForOrganization,
		permittedOrganizationIds,
		isSuperAdmin,
		invalidateOtherSessions,
	};
}
