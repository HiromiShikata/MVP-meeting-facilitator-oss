import type { UserLoginChallenge } from "../../../entity/UserLoginChallenge";

export interface UserLoginChallengeRepository {
	save(challenge: UserLoginChallenge): Promise<void>;
	/**
	 * Atomically counts one attempt on an unused challenge that is below the limit.
	 * Returns the count after the increment, or null when no row changed.
	 */
	/** Marks an unused challenge as used. Returns false when no row changed. */
	markUsed(tokenHash: string, usedAtIso: string): Promise<boolean>;
	recordFailedAttempt(
		tokenHash: string,
		maxFailedAttempts: number,
	): Promise<number | null>;
	findByTokenHash(tokenHash: string): Promise<UserLoginChallenge | null>;
}
