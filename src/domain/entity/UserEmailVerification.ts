export type UserEmailVerification = {
	id: string;
	email: string;
	codeHash: string;
	expiresAtIso: string;
	lastSentAtIso: string;
	failedAttemptCount: number;
	usedAtIso: string | null;
	signedUpAtIso: string | null;
};
