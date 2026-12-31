import type { UserLoginChallenge } from "../../../domain/entity/UserLoginChallenge";
import type { UserLoginChallengeRepository } from "../../../domain/usecase/adapter-interface/repository/UserLoginChallengeRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	token_hash: string;
	user_id: string;
	tenant_id: string;
	expires_at_iso: string;
	failed_attempts: number;
	used_at_iso: string | null;
};

const map = (row: Row): UserLoginChallenge => ({
	tokenHash: row.token_hash,
	userId: row.user_id,
	tenantId: row.tenant_id,
	expiresAtIso: row.expires_at_iso,
	failedAttempts: row.failed_attempts,
	usedAtIso: row.used_at_iso,
});

export class D1UserLoginChallengeRepository
	implements UserLoginChallengeRepository
{
	constructor(private readonly db: D1RepositoryDatabase) {}

	async save(challenge: UserLoginChallenge) {
		await this.db
			.prepare(
				"INSERT INTO user_login_challenges (token_hash,user_id,tenant_id,expires_at_iso,failed_attempts,used_at_iso) VALUES (?,?,?,?,?,?) ON CONFLICT(token_hash) DO UPDATE SET user_id=excluded.user_id,tenant_id=excluded.tenant_id,expires_at_iso=excluded.expires_at_iso,failed_attempts=excluded.failed_attempts,used_at_iso=excluded.used_at_iso",
			)
			.bind(
				challenge.tokenHash,
				challenge.userId,
				challenge.tenantId,
				challenge.expiresAtIso,
				challenge.failedAttempts,
				challenge.usedAtIso,
			)
			.run();
	}

	async markUsed(tokenHash: string, usedAtIso: string) {
		const row = await this.db
			.prepare(
				"UPDATE user_login_challenges SET used_at_iso = ? WHERE token_hash = ? AND used_at_iso IS NULL RETURNING token_hash",
			)
			.bind(usedAtIso, tokenHash)
			.first<{ token_hash: string }>();
		return row !== null;
	}

	async recordFailedAttempt(tokenHash: string, maxFailedAttempts: number) {
		const row = await this.db
			.prepare(
				"UPDATE user_login_challenges SET failed_attempts = failed_attempts + 1 WHERE token_hash = ? AND failed_attempts < ? AND used_at_iso IS NULL RETURNING failed_attempts",
			)
			.bind(tokenHash, maxFailedAttempts)
			.first<{ failed_attempts: number }>();
		return row?.failed_attempts ?? null;
	}

	async findByTokenHash(tokenHash: string) {
		const row = await this.db
			.prepare(
				"SELECT token_hash, user_id, tenant_id, expires_at_iso, failed_attempts, used_at_iso FROM user_login_challenges WHERE token_hash = ?",
			)
			.bind(tokenHash)
			.first<Row>();
		return row ? map(row) : null;
	}
}
