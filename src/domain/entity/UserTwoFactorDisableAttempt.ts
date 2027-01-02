export type UserTwoFactorDisableAttempt = {
	userId: string;
	failedAttempts: number;
	lockedUntilIso: string | null;
};
