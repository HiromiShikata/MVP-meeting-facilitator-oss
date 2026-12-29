import { hashPassword } from "../entity/UserPassword";
import type {
	Clock,
	InvitationRepository,
	UserRepository,
	UserRoleGrantRepository,
} from "./adapter-interface/repository";
import { hashToken as defaultHashToken } from "./tokenHash";
export async function UserInvitationAccept(
	deps: {
		invitations: InvitationRepository;
		users: UserRepository;
		hashToken?: (value: string) => Promise<string>;
		clock: Clock;
		hashPassword?: (value: string) => Promise<string>;
		grants?: UserRoleGrantRepository;
	},
	input: { invitationToken: string; password: string },
) {
	const invitation = await deps.invitations.findByTokenHash(
		await (deps.hashToken ?? defaultHashToken)(input.invitationToken),
	);
	if (!invitation)
		return { ok: false as const, reason: "invitationNotFound" as const };
	if (invitation.expiresAtIso < deps.clock.nowIso())
		return { ok: false as const, reason: "invitationExpired" as const };
	if (invitation.acceptedAtIso)
		return { ok: false as const, reason: "invitationAlreadyAccepted" as const };
	if (input.password.length < 8)
		return { ok: false as const, reason: "passwordTooShort" as const };
	const user = await deps.users.findByTenantAndEmail(
		invitation.tenantId,
		invitation.email,
	);
	if (!user) return { ok: false as const, reason: "userNotFound" as const };
	if (user.passwordHash !== null)
		return { ok: false as const, reason: "userAlreadyHasPassword" as const };
	user.passwordHash = await (deps.hashPassword ?? hashPassword)(input.password);
	await deps.users.save(user);
	if (deps.grants)
		await deps.grants.replaceByUser(
			user.id,
			invitation.roleIds.map((roleId) => ({
				userId: user.id,
				roleId,
				viewableOrganizationIds: user.organizationId
					? [user.organizationId]
					: [],
				includeChildren: true,
			})),
		);
	invitation.acceptedAtIso = deps.clock.nowIso();
	await deps.invitations.save(invitation);
	return { ok: true as const, userId: user.id };
}
