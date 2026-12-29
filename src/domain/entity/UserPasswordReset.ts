export type UserPasswordReset = {
	userId: string;
	codeHash: string;
	expiresAtIso: string;
	failedAttempts: number;
	usedAtIso: string | null;
};
