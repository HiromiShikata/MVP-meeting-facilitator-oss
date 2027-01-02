import {
	isSamlSignOnRequest,
	type TenantSignOnRequest,
} from "../../../domain/entity/TenantSignOnRequest";
import type { TenantSignOnRequestRepository } from "../../../domain/usecase/adapter-interface/repository/TenantSignOnRequestRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	state_hash: string;
	tenant_id: string;
	nonce_hash: string | null;
	encrypted_pkce_verifier: string | null;
	encrypted_saml_request_id: string | null;
	expires_at_iso: string;
	used_at_iso: string | null;
};

const SELECT_COLUMNS =
	"state_hash, tenant_id, nonce_hash, encrypted_pkce_verifier, encrypted_saml_request_id, expires_at_iso, used_at_iso";

const toEntity = (row: Row): TenantSignOnRequest =>
	row.encrypted_saml_request_id !== null
		? {
				protocol: "saml",
				stateHash: row.state_hash,
				tenantId: row.tenant_id,
				encryptedRequestId: row.encrypted_saml_request_id,
				expiresAtIso: row.expires_at_iso,
				usedAtIso: row.used_at_iso,
			}
		: {
				stateHash: row.state_hash,
				tenantId: row.tenant_id,
				nonceHash: row.nonce_hash ?? "",
				encryptedPkceVerifier: row.encrypted_pkce_verifier ?? "",
				expiresAtIso: row.expires_at_iso,
				usedAtIso: row.used_at_iso,
			};

export class D1TenantSignOnRequestRepository
	implements TenantSignOnRequestRepository
{
	constructor(private readonly db: D1RepositoryDatabase) {}

	async save(request: TenantSignOnRequest) {
		const [nonceHash, encryptedPkceVerifier, encryptedRequestId] =
			isSamlSignOnRequest(request)
				? [null, null, request.encryptedRequestId]
				: [request.nonceHash, request.encryptedPkceVerifier, null];
		await this.db
			.prepare(
				`INSERT INTO tenant_sign_on_requests (${SELECT_COLUMNS})
				VALUES (?, ?, ?, ?, ?, ?, ?)`,
			)
			.bind(
				request.stateHash,
				request.tenantId,
				nonceHash,
				encryptedPkceVerifier,
				encryptedRequestId,
				request.expiresAtIso,
				request.usedAtIso,
			)
			.run();
	}

	async findByStateHash(stateHash: string) {
		const row = await this.db
			.prepare(
				`SELECT ${SELECT_COLUMNS} FROM tenant_sign_on_requests WHERE state_hash = ?`,
			)
			.bind(stateHash)
			.first<Row>();
		return row ? toEntity(row) : null;
	}

	async markUsed(stateHash: string, usedAtIso: string) {
		const row = await this.db
			.prepare(
				"UPDATE tenant_sign_on_requests SET used_at_iso = ? WHERE state_hash = ? AND used_at_iso IS NULL RETURNING state_hash",
			)
			.bind(usedAtIso, stateHash)
			.first<{ state_hash: string }>();
		return row !== null;
	}
}
