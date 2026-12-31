import type {
	Clock,
	SessionRepository,
	TenantRepository,
	UserRepository,
} from "./adapter-interface/repository";
import type { User } from "../entity/User";
import type { UserLoginChallengeRepository } from "./adapter-interface/repository/UserLoginChallengeRepository";
import type { UserTwoFactorAuthenticationRepository } from "./adapter-interface/repository/UserTwoFactorAuthenticationRepository";
import { verifySecondFactor } from "./secondFactor";

const maxFailedAttempts = 5;

type Dependencies = {
	users: UserRepository;
	tenants: TenantRepository;
	sessions: SessionRepository;
	challenges: UserLoginChallengeRepository;
	twoFactors: UserTwoFactorAuthenticationRepository;
	clock: Clock;
	hashToken: (value: string) => Promise<string>;
	newSessionToken: () => string;
	secretKey: CryptoKey;
	onBackupCodeUsed?: (user: User) => Promise<void>;
};

export async function UserLoginTwoFactorVerify(
	deps: Dependencies,
	input: { challengeToken: string; code: string },
) {
	const invalid = { ok: false as const, reason: "invalidCredentials" as const };
	const challenge = await deps.challenges.findByTokenHash(
		await deps.hashToken(input.challengeToken),
	);
	const nowIso = deps.clock.nowIso();
	if (
		!challenge ||
		challenge.usedAtIso !== null ||
		challenge.expiresAtIso <= nowIso ||
		challenge.failedAttempts >= maxFailedAttempts
	)
		return invalid;
	const twoFactor = await deps.twoFactors.findByUserId(challenge.userId);
	if (!twoFactor?.enabled) return invalid;
	const failedAttempts = await deps.challenges.recordFailedAttempt(
		challenge.tokenHash,
		maxFailedAttempts,
	);
	if (failedAttempts === null) return invalid;
	const verified = await verifySecondFactor({
		key: deps.secretKey,
		twoFactor,
		code: input.code,
		nowIso,
		hashToken: deps.hashToken,
	});
	if (!verified.ok) return invalid;
	const user = await deps.users.findById(challenge.userId);
	if (!user || user.tenantId !== challenge.tenantId) return invalid;
	const tenant =
		(await deps.tenants.list()).find((value) => value.id === user.tenantId) ??
		null;
	if (!tenant) return invalid;
	if (tenant.status === "stopped")
		return { ok: false as const, reason: "tenantStopped" as const };
	if (user.status === "suspended")
		return { ok: false as const, reason: "userSuspended" as const };
	if (!(await deps.challenges.markUsed(challenge.tokenHash, nowIso)))
		return invalid;
	if (
		!(await deps.twoFactors.replaceIfUnchanged(twoFactor, verified.twoFactor))
	)
		return invalid;
	const sessionToken = deps.newSessionToken();
	const now = Date.parse(nowIso);
	await deps.sessions.save({
		tokenHash: await deps.hashToken(sessionToken),
		userId: user.id,
		tenantId: tenant.id,
		expiresAtIso: new Date(now + 12 * 60 * 60 * 1000).toISOString(),
	});
	if (
		deps.onBackupCodeUsed &&
		verified.twoFactor.backupCodeHashes.length <
			twoFactor.backupCodeHashes.length
	)
		await deps.onBackupCodeUsed(user);
	return { ok: true as const, sessionToken, userId: user.id };
}
