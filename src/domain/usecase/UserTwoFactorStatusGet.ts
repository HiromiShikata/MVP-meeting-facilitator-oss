import type { UserTwoFactorAuthenticationRepository } from "./adapter-interface/repository/UserTwoFactorAuthenticationRepository";

export async function UserTwoFactorStatusGet(
	deps: { twoFactors: UserTwoFactorAuthenticationRepository },
	input: { userId: string },
) {
	const twoFactor = await deps.twoFactors.findByUserId(input.userId);
	return {
		enabled: twoFactor?.enabled ?? false,
		backupCodesRemaining: twoFactor?.enabled
			? twoFactor.backupCodeHashes.length
			: 0,
	};
}
