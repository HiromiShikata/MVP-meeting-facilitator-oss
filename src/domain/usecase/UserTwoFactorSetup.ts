import type { UserTwoFactorAuthenticationRepository } from "./adapter-interface/repository/UserTwoFactorAuthenticationRepository";
import { encryptSecret } from "./secretCipher";
import { base32Encode, otpAuthUri } from "./totp";

type Dependencies = {
	twoFactors: UserTwoFactorAuthenticationRepository;
	secretKey: CryptoKey;
	newTotpSecret: () => Uint8Array;
};

export async function UserTwoFactorSetup(
	deps: Dependencies,
	input: { userId: string; issuer: string; accountName: string },
) {
	const existing = await deps.twoFactors.findByUserId(input.userId);
	if (existing?.enabled)
		return { ok: false as const, reason: "conflict" as const };
	const secretBase32 = base32Encode(deps.newTotpSecret());
	await deps.twoFactors.save({
		userId: input.userId,
		encryptedSecret: await encryptSecret(deps.secretKey, secretBase32),
		enabled: false,
		lastUsedTimeStep: null,
		backupCodeHashes: [],
	});
	return {
		ok: true as const,
		otpAuthUri: otpAuthUri({
			issuer: input.issuer,
			accountName: input.accountName,
			secretBase32,
		}),
	};
}
