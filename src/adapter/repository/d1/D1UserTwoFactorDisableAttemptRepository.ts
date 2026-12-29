import type { UserTwoFactorDisableAttempt } from "../../../domain/entity/UserTwoFactorDisableAttempt";
import type { UserTwoFactorDisableAttemptRepository } from "../../../domain/usecase/adapter-interface/repository/UserTwoFactorDisableAttemptRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	user_id: string;
	failed_attempts: number;
	locked_until_iso: string | null;
};

export class D1UserTwoFactorDisableAttemptRepository
	implements UserTwoFactorDisableAttemptRepository
{
	constructor(private readonly db: D1RepositoryDatabase) {}

	async findByUserId(userId: string) {
		const row = await this.db
			.prepare(
				"SELECT user_id, failed_attempts, locked_until_iso FROM user_two_factor_disable_attempts WHERE user_id = ?",
			)
			.bind(userId)
			.first<Row>();
		if (!row) return null;
		return {
			userId: row.user_id,
			failedAttempts: row.failed_attempts,
			lockedUntilIso: row.locked_until_iso,
		} satisfies UserTwoFactorDisableAttempt;
	}

	async save(attempt: UserTwoFactorDisableAttempt) {
		await this.db
			.prepare(
				"INSERT INTO user_two_factor_disable_attempts (user_id, failed_attempts, locked_until_iso) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET failed_attempts=excluded.failed_attempts, locked_until_iso=excluded.locked_until_iso",
			)
			.bind(attempt.userId, attempt.failedAttempts, attempt.lockedUntilIso)
			.run();
	}

	async deleteByUserId(userId: string) {
		await this.db
			.prepare("DELETE FROM user_two_factor_disable_attempts WHERE user_id = ?")
			.bind(userId)
			.run();
	}
}
