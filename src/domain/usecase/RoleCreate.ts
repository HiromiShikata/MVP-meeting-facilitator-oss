import { PERMISSION_KEYS, type PermissionKey } from "../entity/Permission";
import type { RoleRepository } from "./adapter-interface/repository";
export async function RoleCreate(
	deps: { roles: RoleRepository },
	input: { tenantId: string; name: string; permissions: string[] },
) {
	if (!input.name) return { ok: false as const, reason: "nameEmpty" as const };
	const roles = await deps.roles.listByTenant(input.tenantId);
	if (roles.some((role) => role.name === input.name))
		return { ok: false as const, reason: "nameDuplicated" as const };
	if (
		input.permissions.some(
			(permission) =>
				!(PERMISSION_KEYS as readonly string[]).includes(permission),
		)
	)
		return { ok: false as const, reason: "unknownPermission" as const };
	await deps.roles.save({
		id: crypto.randomUUID(),
		tenantId: input.tenantId,
		name: input.name,
		fixed: null,
		permissions: input.permissions as PermissionKey[],
	});
	return { ok: true as const };
}
