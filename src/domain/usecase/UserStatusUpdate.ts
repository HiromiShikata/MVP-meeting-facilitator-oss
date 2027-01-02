import type {
	RoleRepository,
	UserRepository,
	UserRoleGrantRepository,
} from "./adapter-interface/repository";
export async function UserStatusUpdate(
	deps: {
		users: UserRepository;
		roles: RoleRepository;
		grants: UserRoleGrantRepository;
	},
	input: {
		userId: string;
		status: "active" | "suspended";
		actorUserId?: string;
	},
): Promise<
	| { ok: true }
	| { ok: false; reason: "lastOwner" | "fixedRoleRequiresFixedActor" }
> {
	const target = await deps.users.findById(input.userId);
	if (target && input.actorUserId) {
		const roles = await deps.roles.listByTenant(target.tenantId);
		const targetGrants = await deps.grants.listByUser(target.id);
		const targetFixed = roles.find((role) =>
			targetGrants.some((grant) => grant.roleId === role.id && role.fixed),
		);
		if (targetFixed) {
			const actorGrants = await deps.grants.listByUser(input.actorUserId);
			const actorFixed = roles.some((role) =>
				actorGrants.some((grant) => grant.roleId === role.id && role.fixed),
			);
			if (!actorFixed)
				return { ok: false, reason: "fixedRoleRequiresFixedActor" };
		}
	}
	if (input.status === "suspended") {
		const user = await deps.users.findById(input.userId);
		if (user) {
			const roles = await deps.roles.listByTenant(user.tenantId);
			for (const fixed of ["owner", "superAdmin"] as const) {
				const role = roles.find((item) => item.fixed === fixed);
				if (!role) continue;
				const holders = (await deps.users.listByTenant(user.tenantId)).filter(
					(candidate) =>
						candidate.status === "active" && candidate.id !== user.id,
				);
				const remaining = (
					await Promise.all(
						holders.map(async (candidate) =>
							(
								await deps.grants.listByUser(candidate.id)
							).some((grant) => grant.roleId === role.id),
						),
					)
				).filter(Boolean).length;
				if (
					remaining === 0 &&
					(await deps.grants.listByUser(user.id)).some(
						(grant) => grant.roleId === role.id,
					)
				)
					return { ok: false, reason: "lastOwner" };
			}
		}
	}
	return { ok: true };
}
