export type UserLoginChallenge = {
	tokenHash: string;
	userId: string;
	tenantId: string;
	expiresAtIso: string;
	failedAttempts: number;
	usedAtIso: string | null;
};
