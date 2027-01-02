export type UserTwoFactorAuthentication = {
	userId: string;
	encryptedSecret: string;
	enabled: boolean;
	lastUsedTimeStep: number | null;
	backupCodeHashes: string[];
};
