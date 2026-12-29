import type {
	RoleRepository,
	UserRoleGrantRepository,
} from "./adapter-interface/repository";
export async function RoleDelete(
	deps:
		| { roles: RoleRepository; grants: UserRoleGrantRepository }
		| { roleId: string; tenantId: string },
	input: { tenantId: string; roleId: string },
) {
	if (!("roles" in deps))
		return deps.roleId === "role-owner" || deps.roleId === "role-super-admin"
			? { ok: false as const, reason: "fixedRoleCannotDelete" as const }
			: { ok: true as const };
	const role = await deps.roles.findById(input.roleId);
	if (!role || role.tenantId !== input.tenantId)
		return { ok: false as const, reason: "roleNotFound" as const };
	if (role.fixed)
		return { ok: false as const, reason: "fixedRoleCannotDelete" as const };
	if (deps.grants.deleteByRole) await deps.grants.deleteByRole(input.roleId);
	await deps.roles.delete(input.roleId);
	return { ok: true as const };
}
