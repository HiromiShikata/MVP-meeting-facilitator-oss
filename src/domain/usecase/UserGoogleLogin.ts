import type { User } from "../entity/User";
import type {
	Clock,
	SessionRepository,
	TenantRepository,
	UserRepository,
} from "./adapter-interface/repository";

type Dependencies = {
	users: UserRepository;
	sessions: SessionRepository;
	tenants: TenantRepository;
	clock: Clock;
	newSessionToken: () => string;
	hashToken: (value: string) => Promise<string>;
	secondFactorChallenge?: (user: User) => Promise<string | null>;
};

export async function UserGoogleLogin(deps: Dependencies, userId: string) {
	const user = await deps.users.findById(userId);
	const tenant = user
		? deps.tenants.findById
			? await deps.tenants.findById(user.tenantId)
			: ((await deps.tenants.list()).find(
					(value) => value.id === user.tenantId,
				) ?? null)
		: null;
	if (user?.status !== "active" || !tenant || tenant.status === "stopped")
		return { ok: false as const, reason: "invalidCredentials" as const };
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
		tokenHash: await deps.hashToken(sessionToken),
		userId: user.id,
		tenantId: tenant.id,
		expiresAtIso: new Date(now + 12 * 60 * 60 * 1000).toISOString(),
	});
	return { ok: true as const, sessionToken, tenantSlug: tenant.slug };
}
