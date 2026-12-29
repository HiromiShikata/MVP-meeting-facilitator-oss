import type { UserTwoFactorAuthentication } from "../../../entity/UserTwoFactorAuthentication";

export interface UserTwoFactorAuthenticationRepository {
	save(twoFactor: UserTwoFactorAuthentication): Promise<void>;
	findByUserId(userId: string): Promise<UserTwoFactorAuthentication | null>;
	deleteByUserId(userId: string): Promise<void>;
}
