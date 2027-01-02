import type { UserTwoFactorAuthentication } from "../entity/UserTwoFactorAuthentication";
import { decryptSecret } from "./secretCipher";
import { secureEquals } from "./secureEquals";
import { base32Decode, matchTotpStep, totpTimeStep } from "./totp";

type Verified =
	{ ok: true; twoFactor: UserTwoFactorAuthentication } | { ok: false };

export async function verifyTotp(input: {
	key: CryptoKey;
	twoFactor: UserTwoFactorAuthentication;
	code: string;
	nowIso: string;
}): Promise<Verified> {
	const secret = base32Decode(
		await decryptSecret(input.key, input.twoFactor.encryptedSecret),
	);
	const step = await matchTotpStep({
		secret,
		code: input.code,
		timeStep: totpTimeStep(input.nowIso),
		lastUsedTimeStep: input.twoFactor.lastUsedTimeStep,
	});
	if (step === null) return { ok: false };
	return {
		ok: true,
		twoFactor: { ...input.twoFactor, lastUsedTimeStep: step },
	};
}

export async function verifySecondFactor(input: {
	key: CryptoKey;
	twoFactor: UserTwoFactorAuthentication;
	code: string;
	nowIso: string;
	hashToken: (value: string) => Promise<string>;
}): Promise<Verified> {
	const totp = await verifyTotp(input);
	if (totp.ok) return totp;
	const codeHash = await input.hashToken(input.code);
	let matchedIndex = -1;
	input.twoFactor.backupCodeHashes.forEach((hash, index) => {
		if (secureEquals(hash, codeHash) && matchedIndex < 0) matchedIndex = index;
	});
	if (matchedIndex < 0) return { ok: false };
	return {
		ok: true,
		twoFactor: {
			...input.twoFactor,
			backupCodeHashes: input.twoFactor.backupCodeHashes.filter(
				(_hash, index) => index !== matchedIndex,
			),
		},
	};
}
