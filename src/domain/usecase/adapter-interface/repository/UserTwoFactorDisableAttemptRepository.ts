import type { UserTwoFactorDisableAttempt } from "../../../entity/UserTwoFactorDisableAttempt";

export interface UserTwoFactorDisableAttemptRepository {
	findByUserId(userId: string): Promise<UserTwoFactorDisableAttempt | null>;
	save(attempt: UserTwoFactorDisableAttempt): Promise<void>;
	deleteByUserId(userId: string): Promise<void>;
}
