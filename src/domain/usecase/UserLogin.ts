import { verifyPassword } from "../entity/UserPassword";
import type {
	Clock,
	SessionRepository,
	TenantRepository,
	UserRepository,
} from "./adapter-interface/repository";
import { hashToken as defaultHashToken } from "./tokenHash";
import type { User } from "../entity/User";
type Dependencies = {
	users: UserRepository;
	sessions: SessionRepository;
	tenants: TenantRepository;
	clock: Clock;
	newSessionToken: () => string;
	hashToken?: (value: string) => Promise<string>;
	verifyPassword?: (value: string, hashed: string) => Promise<boolean>;
	secondFactorChallenge?: (user: User) => Promise<string | null>;
};
export async function UserLogin(
	deps: Dependencies,
	input: { email: string; password: string },
) {
	const matchingUsers = [];
	for (const user of await deps.users.findAllByEmail(input.email)) {
		if (
			user.passwordHash &&
			(await (deps.verifyPassword ?? verifyPassword)(
				input.password,
				user.passwordHash,
			))
		)
			matchingUsers.push(user);
	}
	if (matchingUsers.length !== 1)
		return { ok: false as const, reason: "invalidCredentials" as const };
	const user = matchingUsers[0];
	const tenant = deps.tenants.findById
		? await deps.tenants.findById(user.tenantId)
		: ((await deps.tenants.list()).find(
				(value) => value.id === user.tenantId,
			) ?? null);
	if (!tenant)
		return { ok: false as const, reason: "invalidCredentials" as const };
	if (tenant.status === "stopped")
		return { ok: false as const, reason: "tenantStopped" as const };
	if (user.status === "suspended")
		return { ok: false as const, reason: "userSuspended" as const };
	const challengeToken = deps.secondFactorChallenge
		? await deps.secondFactorChallenge(user)
		: null;
	if (challengeToken !== null)
		return {
			ok: true as const,
			twoFactorRequired: true as const,
			challengeToken,
		};
	const sessionToken = deps.newSessionToken();
	const now = Date.parse(deps.clock.nowIso());
	await deps.sessions.save({
		tokenHash: await (deps.hashToken ?? defaultHashToken)(sessionToken),
		userId: user.id,
		tenantId: tenant.id,
		expiresAtIso: new Date(now + 12 * 60 * 60 * 1000).toISOString(),
	});
	return { ok: true as const, sessionToken, userId: user.id };
}
