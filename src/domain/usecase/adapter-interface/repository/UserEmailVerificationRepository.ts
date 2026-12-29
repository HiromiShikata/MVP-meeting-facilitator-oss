import type { UserEmailVerification } from "../../../entity/UserEmailVerification";
export interface UserEmailVerificationRepository {
	findLatestByEmail(email: string): Promise<UserEmailVerification | null>;
	save(verification: UserEmailVerification): Promise<void>;
	deleteByEmails(emails: string[]): Promise<void>;
	deleteExpiredWithoutSignUpBefore(cutoffIso: string): Promise<void>;
}
