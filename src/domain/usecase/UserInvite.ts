import type {
	Clock,
	InvitationRepository,
	OrganizationRepository,
	UserRepository,
} from "./adapter-interface/repository";
import { normalizeEmailAddress } from "../entity/EmailAddress";
import { hashToken as defaultHashToken } from "./tokenHash";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export async function UserInvite(
	deps: {
		invitations: InvitationRepository;
		users: UserRepository;
		organizations: OrganizationRepository;
		clock: Clock;
		newInvitationToken: () => string;
		hashToken?: (value: string) => Promise<string>;
	},
	input: {
		tenantId: string;
		email: string;
		name: string;
		organizationId: string | null;
		roleIds: string[];
		expiresInHours: number;
	},
) {
	const email = normalizeEmailAddress(input.email);
	if (!EMAIL.test(email))
		return { ok: false as const, reason: "invalidEmail" as const };
	const existing = await deps.users.findByTenantAndEmail(input.tenantId, email);
	if (existing)
		return { ok: false as const, reason: "emailAlreadyRegistered" as const };
	const user = existing ?? {
		id: crypto.randomUUID(),
		tenantId: input.tenantId,
		name: input.name,
		email,
		organizationId: input.organizationId,
		status: "active" as const,
		passwordHash: null,
	};
	user.name = input.name;
	user.organizationId = input.organizationId;
	await deps.users.save(user);
	const token = deps.newInvitationToken();
	await deps.invitations.save({
		tokenHash: await (deps.hashToken ?? defaultHashToken)(token),
		tenantId: input.tenantId,
		email,
		roleIds: [...input.roleIds],
		expiresAtIso: new Date(
			Date.parse(deps.clock.nowIso()) + input.expiresInHours * 3600000,
		).toISOString(),
		acceptedAtIso: null,
	});
	return { ok: true as const, invitationToken: token };
}
