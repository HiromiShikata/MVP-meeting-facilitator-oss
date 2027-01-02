import {
	GrantChangeAuthorize,
	type GrantActor,
} from "../../../domain/usecase/GrantChangeAuthorize";
import type { createAuth } from "./auth";
import type { FacilitatorDeps } from "./restTypes";

type Auth = ReturnType<typeof createAuth>;
export type AuthenticatedCurrent = NonNullable<
	Awaited<ReturnType<Auth["authenticate"]>>
>;

export async function grantActorOf(
	deps: FacilitatorDeps,
	auth: Auth,
	current: AuthenticatedCurrent,
): Promise<GrantActor> {
	const roles = await deps.roles.listByTenant(current.tenant.id);
	const ownerRole = roles.find((role) => role.fixed === "owner");
	const grants = await deps.grants.listByUser(current.user.id);
	return {
		userId: current.user.id,
		isOwner: ownerRole
			? grants.some((grant) => grant.roleId === ownerRole.id)
			: false,
		isSuperAdmin: await auth.isSuperAdmin(current),
		holds: (permission) => auth.permitted(current, permission),
	};
}

export async function authorizeGrantWrite(
	deps: FacilitatorDeps,
	actor: GrantActor,
	input: {
		tenantId: string;
		targetUserId: string | null;
		nextRoleIds: readonly string[];
	},
): Promise<
	| { ok: true }
	| {
			ok: false;
			reason:
				| "lastOwner"
				| "selfTarget"
				| "fixedRoleForbidden"
				| "permissionForbidden";
	  }
> {
	const roles = await deps.roles.listByTenant(input.tenantId);
	const existingRoleIds = input.targetUserId
		? (await deps.grants.listByUser(input.targetUserId)).map(
				(grant) => grant.roleId,
			)
		: [];
	const removedFixed = roles.filter(
		(role) =>
			role.fixed !== null &&
			existingRoleIds.includes(role.id) &&
			!input.nextRoleIds.includes(role.id),
	);
	for (const role of removedFixed) {
		const remaining = await Promise.all(
			(await deps.users.listByTenant(input.tenantId))
				.filter(
					(candidate) =>
						candidate.status === "active" &&
						candidate.id !== input.targetUserId,
				)
				.map(async (candidate) =>
					(await deps.grants.listByUser(candidate.id)).some(
						(grant) => grant.roleId === role.id,
					),
				),
		);
		if (!remaining.some(Boolean)) return { ok: false, reason: "lastOwner" };
	}
	const changedIds = [
		...new Set([...existingRoleIds, ...input.nextRoleIds]),
	].filter(
		(id) => existingRoleIds.includes(id) !== input.nextRoleIds.includes(id),
	);
	const changedRoles = roles.filter((role) => changedIds.includes(role.id));
	return GrantChangeAuthorize({
		actor,
		targetUserId: input.targetUserId,
		changedRoles,
	});
}
