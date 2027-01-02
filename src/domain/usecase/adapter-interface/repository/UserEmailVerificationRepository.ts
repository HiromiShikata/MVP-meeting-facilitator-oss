import type { UserEmailVerification } from "../../../entity/UserEmailVerification";
export interface UserEmailVerificationRepository {
	findLatestByEmail(email: string): Promise<UserEmailVerification | null>;
	save(verification: UserEmailVerification): Promise<void>;
	/**
	 * Atomically counts one attempt on an unused verification that is below the limit.
	 * Returns the count after the increment, or null when no row changed.
	 */
	/** Marks an unused verification as used. Returns false when no row changed. */
	markUsed(id: string, usedAtIso: string): Promise<boolean>;
	recordFailedAttempt(
		id: string,
		maxFailedAttemptCount: number,
	): Promise<number | null>;
	deleteByEmails(emails: string[]): Promise<void>;
	deleteExpiredWithoutSignUpBefore(cutoffIso: string): Promise<void>;
}
