import type { Session } from "../../../domain/entity/Session";
import type { SessionRepository } from "../../../domain/usecase/adapter-interface/repository";
import type { UserSessionRevocationRepository } from "../../../domain/usecase/adapter-interface/repository/UserSessionRevocationRepository";

type Database = {
	prepare(query: string): {
		bind(...values: string[]): {
			run(): Promise<unknown>;
			first<T>(): Promise<T | null>;
		};
	};
};

type SessionRow = {
	token_hash: string;
	user_id: string;
	tenant_id: string;
	expires_at_iso: string;
};

const mapSession = (row: SessionRow): Session => ({
	tokenHash: row.token_hash,
	userId: row.user_id,
	tenantId: row.tenant_id,
	expiresAtIso: row.expires_at_iso,
});

export class D1SessionRepository
	implements SessionRepository, UserSessionRevocationRepository
{
	constructor(private readonly database: Database) {}

	async save(session: Session) {
		await this.database
			.prepare(
				"INSERT INTO sessions (token_hash,user_id,tenant_id,expires_at_iso) VALUES (?,?,?,?) ON CONFLICT(token_hash) DO UPDATE SET user_id=excluded.user_id,tenant_id=excluded.tenant_id,expires_at_iso=excluded.expires_at_iso",
			)
			.bind(
				session.tokenHash,
				session.userId,
				session.tenantId,
				session.expiresAtIso,
			)
			.run();
	}

	async findByTokenHash(hash: string) {
		const first = await this.database
			.prepare(
				"SELECT token_hash,user_id,tenant_id,expires_at_iso FROM sessions WHERE token_hash = ?",
			)
			.bind(hash)
			.first<SessionRow>();
		if (!first) return null;

		const row = await this.database
			.prepare(
				"SELECT token_hash,user_id,tenant_id,expires_at_iso FROM sessions WHERE token_hash = ? AND tenant_id = ?",
			)
			.bind(hash, first.tenant_id)
			.first<SessionRow>();
		return row ? mapSession(row) : null;
	}

	async deleteByTokenHash(hash: string) {
		await this.database
			.prepare("DELETE FROM sessions WHERE token_hash = ?")
			.bind(hash)
			.run();
	}

	async deleteOtherByUserId(userId: string, tokenHash: string) {
		await this.database
			.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?")
			.bind(userId, tokenHash)
			.run();
	}

	async deleteAllByUserId(userId: string) {
		await this.database
			.prepare("DELETE FROM sessions WHERE user_id = ?")
			.bind(userId)
			.run();
	}
}
