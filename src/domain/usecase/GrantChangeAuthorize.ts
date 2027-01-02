import type { PermissionKey } from "../entity/Permission";

export type GrantActor = {
	userId: string;
	isOwner: boolean;
	isSuperAdmin: boolean;
	holds: (permission: PermissionKey) => Promise<boolean>;
};

export type GrantRoleView = {
	fixed: "owner" | "superAdmin" | null;
	permissions: readonly PermissionKey[];
};

export type GrantChangeRefusal =
	"selfTarget" | "fixedRoleForbidden" | "permissionForbidden";

export async function GrantChangeAuthorize(input: {
	actor: GrantActor;
	targetUserId: string | null;
	changedRoles: readonly GrantRoleView[];
}): Promise<{ ok: true } | { ok: false; reason: GrantChangeRefusal }> {
	if (input.targetUserId === input.actor.userId)
		return { ok: false, reason: "selfTarget" };
	return RoleReachAuthorize({
		actor: input.actor,
		roles: input.changedRoles,
	});
}

export async function RoleReachAuthorize(input: {
	actor: GrantActor;
	roles: readonly GrantRoleView[];
}): Promise<{ ok: true } | { ok: false; reason: GrantChangeRefusal }> {
	const { actor, roles } = input;
	for (const role of roles) {
		if (role.fixed === "superAdmin" && !actor.isSuperAdmin)
			return { ok: false, reason: "fixedRoleForbidden" };
		if (role.fixed === "owner" && !actor.isOwner && !actor.isSuperAdmin)
			return { ok: false, reason: "fixedRoleForbidden" };
	}
	if (actor.isOwner || actor.isSuperAdmin) return { ok: true };
	for (const role of roles)
		for (const permission of role.permissions)
			if (!(await actor.holds(permission)))
				return { ok: false, reason: "permissionForbidden" };
	return { ok: true };
}
