import type { UserPasswordReset } from "../../../domain/entity/UserPasswordReset";
import type { UserPasswordResetRepository } from "../../../domain/usecase/adapter-interface/repository/UserPasswordResetRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	user_id: string;
	code_hash: string;
	expires_at_iso: string;
	failed_attempts: number;
	used_at_iso: string | null;
};

const map = (row: Row): UserPasswordReset => ({
	userId: row.user_id,
	codeHash: row.code_hash,
	expiresAtIso: row.expires_at_iso,
	failedAttempts: row.failed_attempts,
	usedAtIso: row.used_at_iso,
});

export class D1UserPasswordResetRepository
	implements UserPasswordResetRepository
{
	constructor(private readonly db: D1RepositoryDatabase) {}

	async save(reset: UserPasswordReset) {
		await this.db
			.prepare(
				"INSERT INTO user_password_resets (user_id,code_hash,expires_at_iso,failed_attempts,used_at_iso) VALUES (?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET code_hash=excluded.code_hash,expires_at_iso=excluded.expires_at_iso,failed_attempts=excluded.failed_attempts,used_at_iso=excluded.used_at_iso",
			)
			.bind(
				reset.userId,
				reset.codeHash,
				reset.expiresAtIso,
				reset.failedAttempts,
				reset.usedAtIso,
			)
			.run();
	}

	async markUsed(userId: string, usedAtIso: string) {
		const row = await this.db
			.prepare(
				"UPDATE user_password_resets SET used_at_iso = ? WHERE user_id = ? AND used_at_iso IS NULL RETURNING user_id",
			)
			.bind(usedAtIso, userId)
			.first<{ user_id: string }>();
		return row !== null;
	}

	async recordFailedAttempt(userId: string, maxFailedAttempts: number) {
		const row = await this.db
			.prepare(
				"UPDATE user_password_resets SET failed_attempts = failed_attempts + 1 WHERE user_id = ? AND failed_attempts < ? AND used_at_iso IS NULL RETURNING failed_attempts",
			)
			.bind(userId, maxFailedAttempts)
			.first<{ failed_attempts: number }>();
		return row?.failed_attempts ?? null;
	}

	async findByUserId(userId: string) {
		const row = await this.db
			.prepare(
				"SELECT user_id, code_hash, expires_at_iso, failed_attempts, used_at_iso FROM user_password_resets WHERE user_id = ?",
			)
			.bind(userId)
			.first<Row>();
		return row ? map(row) : null;
	}
}
