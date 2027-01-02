import type { Clock } from "./adapter-interface/repository";
import type { UserLoginChallengeRepository } from "./adapter-interface/repository/UserLoginChallengeRepository";
import type { UserTwoFactorAuthenticationRepository } from "./adapter-interface/repository/UserTwoFactorAuthenticationRepository";

const expiryMilliseconds = 5 * 60 * 1000;

export type LoginChallengeDependencies = {
	twoFactors: UserTwoFactorAuthenticationRepository;
	challenges: UserLoginChallengeRepository;
	clock: Clock;
	newLoginChallengeToken: () => string;
	hashToken: (value: string) => Promise<string>;
};

export async function UserLoginChallengeCreate(
	deps: LoginChallengeDependencies,
	userId: string,
	tenantId: string,
): Promise<string | null> {
	const twoFactor = await deps.twoFactors.findByUserId(userId);
	if (!twoFactor?.enabled) return null;
	const token = deps.newLoginChallengeToken();
	const now = Date.parse(deps.clock.nowIso());
	await deps.challenges.save({
		tokenHash: await deps.hashToken(token),
		userId,
		tenantId,
		expiresAtIso: new Date(now + expiryMilliseconds).toISOString(),
		failedAttempts: 0,
		usedAtIso: null,
	});
	return token;
}
