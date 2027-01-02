export interface UserSessionRevocationRepository {
	deleteAllByUserId(userId: string): Promise<void>;
}
