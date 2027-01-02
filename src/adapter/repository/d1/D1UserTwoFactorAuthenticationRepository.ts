import type { UserTwoFactorAuthentication } from "../../../domain/entity/UserTwoFactorAuthentication";
import type { UserTwoFactorAuthenticationRepository } from "../../../domain/usecase/adapter-interface/repository/UserTwoFactorAuthenticationRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	user_id: string;
	encrypted_secret: string;
	enabled: number;
	last_used_time_step: number | null;
	backup_code_hashes_json: string;
};

const map = (row: Row): UserTwoFactorAuthentication => ({
	userId: row.user_id,
	encryptedSecret: row.encrypted_secret,
	enabled: row.enabled === 1,
	lastUsedTimeStep: row.last_used_time_step,
	backupCodeHashes: JSON.parse(row.backup_code_hashes_json) as string[],
});

export class D1UserTwoFactorAuthenticationRepository
	implements UserTwoFactorAuthenticationRepository
{
	constructor(private readonly db: D1RepositoryDatabase) {}

	async save(twoFactor: UserTwoFactorAuthentication) {
		await this.db
			.prepare(
				"INSERT INTO user_two_factor_authentications (user_id,encrypted_secret,enabled,last_used_time_step,backup_code_hashes_json) VALUES (?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET encrypted_secret=excluded.encrypted_secret,enabled=excluded.enabled,last_used_time_step=excluded.last_used_time_step,backup_code_hashes_json=excluded.backup_code_hashes_json",
			)
			.bind(
				twoFactor.userId,
				twoFactor.encryptedSecret,
				twoFactor.enabled ? 1 : 0,
				twoFactor.lastUsedTimeStep,
				JSON.stringify(twoFactor.backupCodeHashes),
			)
			.run();
	}

	async findByUserId(userId: string) {
		const row = await this.db
			.prepare(
				"SELECT user_id, encrypted_secret, enabled, last_used_time_step, backup_code_hashes_json FROM user_two_factor_authentications WHERE user_id = ?",
			)
			.bind(userId)
			.first<Row>();
		return row ? map(row) : null;
	}

	async replaceIfUnchanged(
		expected: UserTwoFactorAuthentication,
		next: UserTwoFactorAuthentication,
	) {
		const row = await this.db
			.prepare(
				"UPDATE user_two_factor_authentications SET encrypted_secret = ?, enabled = ?, last_used_time_step = ?, backup_code_hashes_json = ? WHERE user_id = ? AND last_used_time_step IS ? AND backup_code_hashes_json = ? RETURNING user_id",
			)
			.bind(
				next.encryptedSecret,
				next.enabled ? 1 : 0,
				next.lastUsedTimeStep,
				JSON.stringify(next.backupCodeHashes),
				expected.userId,
				expected.lastUsedTimeStep,
				JSON.stringify(expected.backupCodeHashes),
			)
			.first<{ user_id: string }>();
		return row !== null;
	}

	async deleteByUserId(userId: string) {
		await this.db
			.prepare("DELETE FROM user_two_factor_authentications WHERE user_id = ?")
			.bind(userId)
			.run();
	}
}
