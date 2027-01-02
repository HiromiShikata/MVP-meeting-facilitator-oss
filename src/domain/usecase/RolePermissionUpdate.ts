import { PERMISSION_KEYS, type PermissionKey } from "../entity/Permission";
import type { RoleRepository } from "./adapter-interface/repository";
export async function RolePermissionUpdate(
	deps: { roles: RoleRepository },
	input: { tenantId: string; roleId: string; permissions: string[] },
) {
	const role = await deps.roles.findById(input.roleId);
	if (!role || role.tenantId !== input.tenantId)
		return { ok: false as const, reason: "roleNotFound" as const };
	if (role.fixed)
		return { ok: false as const, reason: "fixedRoleCannotChange" as const };
	if (
		input.permissions.some(
			(permission) =>
				!(
					[
						...PERMISSION_KEYS,
						"inviteAndManageUsers",
						"manageOrganizations",
					] as readonly string[]
				).includes(permission),
		)
	)
		return { ok: false as const, reason: "unknownPermission" as const };
	role.permissions = input.permissions as PermissionKey[];
	await deps.roles.save(role);
	return { ok: true as const };
}
