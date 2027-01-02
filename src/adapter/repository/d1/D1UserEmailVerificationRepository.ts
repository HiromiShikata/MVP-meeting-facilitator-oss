import type { UserEmailVerification } from "../../../domain/entity/UserEmailVerification";
import type { UserEmailVerificationRepository } from "../../../domain/usecase/adapter-interface/repository/UserEmailVerificationRepository";
import {
	chunkValues,
	D1_IN_LIST_VALUES_PER_STATEMENT,
	inListPlaceholders,
	type D1RepositoryDatabase,
} from "./D1RepositoryDatabase";

type Row = {
	id: string;
	email: string;
	code_hash: string;
	expires_at_iso: string;
	last_sent_at_iso: string;
	failed_attempt_count: number;
	used_at_iso: string | null;
	signed_up_at_iso: string | null;
};

const map = (row: Row): UserEmailVerification => ({
	id: row.id,
	email: row.email,
	codeHash: row.code_hash,
	expiresAtIso: row.expires_at_iso,
	lastSentAtIso: row.last_sent_at_iso,
	failedAttemptCount: row.failed_attempt_count,
	usedAtIso: row.used_at_iso,
	signedUpAtIso: row.signed_up_at_iso,
});

export class D1UserEmailVerificationRepository
	implements UserEmailVerificationRepository
{
	constructor(private readonly db: D1RepositoryDatabase) {}
	async findLatestByEmail(email: string) {
		const row = await this.db
			.prepare(
				"SELECT id, email, code_hash, expires_at_iso, last_sent_at_iso, failed_attempt_count, used_at_iso, signed_up_at_iso FROM user_email_verifications WHERE email = ? ORDER BY last_sent_at_iso DESC LIMIT 1",
			)
			.bind(email)
			.first<Row>();
		return row ? map(row) : null;
	}
	async save(verification: UserEmailVerification) {
		await this.db
			.prepare(
				"INSERT INTO user_email_verifications (id, email, code_hash, expires_at_iso, last_sent_at_iso, failed_attempt_count, used_at_iso, signed_up_at_iso) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET email = excluded.email, code_hash = excluded.code_hash, expires_at_iso = excluded.expires_at_iso, last_sent_at_iso = excluded.last_sent_at_iso, failed_attempt_count = excluded.failed_attempt_count, used_at_iso = excluded.used_at_iso, signed_up_at_iso = excluded.signed_up_at_iso",
			)
			.bind(
				verification.id,
				verification.email,
				verification.codeHash,
				verification.expiresAtIso,
				verification.lastSentAtIso,
				verification.failedAttemptCount,
				verification.usedAtIso,
				verification.signedUpAtIso,
			)
			.run();
	}
	async markUsed(id: string, usedAtIso: string) {
		const row = await this.db
			.prepare(
				"UPDATE user_email_verifications SET used_at_iso = ? WHERE id = ? AND used_at_iso IS NULL RETURNING id",
			)
			.bind(usedAtIso, id)
			.first<{ id: string }>();
		return row !== null;
	}

	async recordFailedAttempt(id: string, maxFailedAttemptCount: number) {
		const row = await this.db
			.prepare(
				"UPDATE user_email_verifications SET failed_attempt_count = failed_attempt_count + 1 WHERE id = ? AND failed_attempt_count < ? AND used_at_iso IS NULL RETURNING failed_attempt_count",
			)
			.bind(id, maxFailedAttemptCount)
			.first<{ failed_attempt_count: number }>();
		return row?.failed_attempt_count ?? null;
	}

	async deleteByEmails(emails: string[]) {
		for (const chunk of chunkValues(
			emails.map((email) => email.toLowerCase()),
			D1_IN_LIST_VALUES_PER_STATEMENT,
		))
			await this.db
				.prepare(
					`DELETE FROM user_email_verifications WHERE lower(email) IN (${inListPlaceholders(chunk.length)})`,
				)
				.bind(...chunk)
				.run();
	}
	async deleteExpiredWithoutSignUpBefore(cutoffIso: string) {
		await this.db
			.prepare(
				"DELETE FROM user_email_verifications WHERE signed_up_at_iso IS NULL AND expires_at_iso <= ?",
			)
			.bind(cutoffIso)
			.run();
	}
}
