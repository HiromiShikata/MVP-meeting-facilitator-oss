import type { UserPasswordReset } from "../../../entity/UserPasswordReset";

export interface UserPasswordResetRepository {
	save(reset: UserPasswordReset): Promise<void>;
	/**
	 * Atomically counts one attempt on an unused reset that is below the limit.
	 * Returns the count after the increment, or null when no row changed.
	 */
	/** Marks an unused reset as used. Returns false when no row changed. */
	markUsed(userId: string, usedAtIso: string): Promise<boolean>;
	recordFailedAttempt(
		userId: string,
		maxFailedAttempts: number,
	): Promise<number | null>;
	findByUserId(userId: string): Promise<UserPasswordReset | null>;
}
