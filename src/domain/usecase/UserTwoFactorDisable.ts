import type { Clock, UserRepository } from "./adapter-interface/repository";
import type { UserTwoFactorAuthenticationRepository } from "./adapter-interface/repository/UserTwoFactorAuthenticationRepository";
import { verifySecondFactor } from "./secondFactor";

type Dependencies = {
	users: UserRepository;
	twoFactors: UserTwoFactorAuthenticationRepository;
	secretKey: CryptoKey;
	clock: Clock;
	hashToken: (value: string) => Promise<string>;
	verifyPassword: (value: string, hashed: string) => Promise<boolean>;
};

export async function UserTwoFactorDisable(
	deps: Dependencies,
	input: { userId: string; password: string; code: string },
) {
	const user = await deps.users.findById(input.userId);
	if (!user || user.passwordHash === null)
		return { ok: false as const, reason: "invalidCredentials" as const };
	if (!(await deps.verifyPassword(input.password, user.passwordHash)))
		return { ok: false as const, reason: "invalidCredentials" as const };
	const twoFactor = await deps.twoFactors.findByUserId(input.userId);
	if (!twoFactor?.enabled)
		return { ok: false as const, reason: "notFound" as const };
	const verified = await verifySecondFactor({
		key: deps.secretKey,
		twoFactor,
		code: input.code,
		nowIso: deps.clock.nowIso(),
		hashToken: deps.hashToken,
	});
	if (!verified.ok)
		return { ok: false as const, reason: "invalidCredentials" as const };
	await deps.twoFactors.deleteByUserId(input.userId);
	return { ok: true as const };
}
