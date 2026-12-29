import type {
	RoleRepository,
	UserRepository,
	UserRoleGrantRepository,
} from "./adapter-interface/repository";
export async function UserRoleGrantReplace(
	deps: {
		users: UserRepository;
		roles: RoleRepository;
		grants: UserRoleGrantRepository;
	},
	input: {
		tenantId: string;
		userId: string;
		grants: {
			roleId: string;
			viewableOrganizationIds: string[];
			includeChildren: boolean;
		}[];
	},
) {
	const user = await deps.users.findById(input.userId);
	if (!user || user.tenantId !== input.tenantId)
		return { ok: false as const, reason: "userNotFound" as const };
	for (const grant of input.grants) {
		const role = await deps.roles.findById(grant.roleId);
		if (!role || role.tenantId !== input.tenantId)
			return { ok: false as const, reason: "roleNotFound" as const };
	}
	await deps.grants.replaceByUser(
		input.userId,
		input.grants.map((grant) => ({ userId: input.userId, ...grant })),
	);
	return { ok: true as const };
}
