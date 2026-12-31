import type { UserTwoFactorAuthentication } from "../../../entity/UserTwoFactorAuthentication";

export interface UserTwoFactorAuthenticationRepository {
	save(twoFactor: UserTwoFactorAuthentication): Promise<void>;
	findByUserId(userId: string): Promise<UserTwoFactorAuthentication | null>;
	/**
	 * Replaces the state only while the stored last used time step and backup codes still equal `expected`.
	 * Returns false when they changed, so a code that a simultaneous request consumed is not accepted again.
	 */
	replaceIfUnchanged(
		expected: UserTwoFactorAuthentication,
		next: UserTwoFactorAuthentication,
	): Promise<boolean>;
	deleteByUserId(userId: string): Promise<void>;
}
