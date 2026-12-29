import type { Invitation } from "../../../domain/entity/Invitation";
import type { InvitationRepository } from "../../../domain/usecase/adapter-interface/repository";

type Database = {
	prepare(query: string): {
		bind(...values: (string | null)[]): {
			run(): Promise<unknown>;
			first<T>(): Promise<T | null>;
		};
	};
};

type InvitationRow = {
	token_hash: string;
	tenant_id: string;
	email: string;
	role_ids_json: string;
	expires_at_iso: string;
	accepted_at_iso: string | null;
};

const mapInvitation = (row: InvitationRow): Invitation => ({
	tokenHash: row.token_hash,
	tenantId: row.tenant_id,
	email: row.email,
	roleIds: JSON.parse(row.role_ids_json) as string[],
	expiresAtIso: row.expires_at_iso,
	acceptedAtIso: row.accepted_at_iso ?? null,
});

const invitationSelect =
	"SELECT token_hash,tenant_id,email,role_ids_json,expires_at_iso,accepted_at_iso FROM invitations";

export class D1InvitationRepository implements InvitationRepository {
	constructor(private readonly database: Database) {}

	async save(invitation: Invitation) {
		const nowIso = new Date().toISOString();
		await this.database
			.prepare(
				"INSERT INTO invitations (id,tenant_id,email,token_hash,role_ids_json,expires_at_iso,accepted_at_iso,created_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(token_hash) DO UPDATE SET accepted_at_iso=excluded.accepted_at_iso",
			)
			.bind(
				crypto.randomUUID(),
				invitation.tenantId,
				invitation.email,
				invitation.tokenHash,
				JSON.stringify(invitation.roleIds),
				invitation.expiresAtIso,
				invitation.acceptedAtIso,
				nowIso,
			)
			.run();
	}

	async findByTokenHash(hash: string) {
		const first = await this.database
			.prepare(`${invitationSelect} WHERE token_hash = ?`)
			.bind(hash)
			.first<InvitationRow>();
		if (!first) return null;

		const row = await this.database
			.prepare(`${invitationSelect} WHERE token_hash = ? AND tenant_id = ?`)
			.bind(hash, first.tenant_id)
			.first<InvitationRow>();
		return row ? mapInvitation(row) : null;
	}
}
