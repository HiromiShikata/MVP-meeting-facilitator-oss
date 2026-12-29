import type { Clock } from "./adapter-interface/repository";
import type { UserTwoFactorAuthenticationRepository } from "./adapter-interface/repository/UserTwoFactorAuthenticationRepository";
import { verifyTotp } from "./secondFactor";

type Dependencies = {
	twoFactors: UserTwoFactorAuthenticationRepository;
	secretKey: CryptoKey;
	clock: Clock;
	newBackupCode: () => string;
	hashToken: (value: string) => Promise<string>;
};

const backupCodeCount = 10;

export async function UserTwoFactorEnable(
	deps: Dependencies,
	input: { userId: string; code: string },
) {
	const pending = await deps.twoFactors.findByUserId(input.userId);
	if (!pending) return { ok: false as const, reason: "notFound" as const };
	if (pending.enabled)
		return { ok: false as const, reason: "conflict" as const };
	const verified = await verifyTotp({
		key: deps.secretKey,
		twoFactor: pending,
		code: input.code,
		nowIso: deps.clock.nowIso(),
	});
	if (!verified.ok)
		return { ok: false as const, reason: "invalidCode" as const };
	const backupCodes = Array.from({ length: backupCodeCount }, () =>
		deps.newBackupCode(),
	);
	await deps.twoFactors.save({
		...verified.twoFactor,
		enabled: true,
		backupCodeHashes: await Promise.all(
			backupCodes.map((code) => deps.hashToken(code)),
		),
	});
	return { ok: true as const, backupCodes };
}
