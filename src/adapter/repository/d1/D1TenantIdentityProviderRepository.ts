import type { TenantIdentityProvider } from "../../../domain/entity/TenantIdentityProvider";
import type { TenantIdentityProviderRepository } from "../../../domain/usecase/adapter-interface/repository/TenantIdentityProviderRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	tenant_id: string;
	protocol: "openIdConnect" | "saml";
	enabled: number;
	issuer: string | null;
	client_id: string | null;
	encrypted_client_secret: string | null;
	saml_entity_id: string | null;
	saml_sso_url: string | null;
	saml_certificate_pem: string | null;
	updated_at_iso: string;
};

const SELECT_COLUMNS =
	"tenant_id, protocol, enabled, issuer, client_id, encrypted_client_secret, saml_entity_id, saml_sso_url, saml_certificate_pem, updated_at_iso";

const toEntity = (row: Row): TenantIdentityProvider => ({
	tenantId: row.tenant_id,
	enabled: row.enabled === 1,
	updatedAtIso: row.updated_at_iso,
	provider:
		row.protocol === "openIdConnect"
			? {
					protocol: "openIdConnect",
					issuer: row.issuer ?? "",
					clientId: row.client_id ?? "",
					encryptedClientSecret: row.encrypted_client_secret ?? "",
				}
			: {
					protocol: "saml",
					entityId: row.saml_entity_id ?? "",
					ssoUrl: row.saml_sso_url ?? "",
					certificatePem: row.saml_certificate_pem ?? "",
				},
});

export class D1TenantIdentityProviderRepository
	implements TenantIdentityProviderRepository
{
	constructor(private readonly db: D1RepositoryDatabase) {}

	async findByTenantId(tenantId: string) {
		const row = await this.db
			.prepare(
				`SELECT ${SELECT_COLUMNS} FROM tenant_identity_providers WHERE tenant_id = ?`,
			)
			.bind(tenantId)
			.first<Row>();
		return row ? toEntity(row) : null;
	}

	async save(identityProvider: TenantIdentityProvider) {
		const provider = identityProvider.provider;
		await this.db
			.prepare(
				`INSERT INTO tenant_identity_providers (${SELECT_COLUMNS})
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
				ON CONFLICT(tenant_id) DO UPDATE SET
				protocol = excluded.protocol,
				enabled = excluded.enabled,
				issuer = excluded.issuer,
				client_id = excluded.client_id,
				encrypted_client_secret = excluded.encrypted_client_secret,
				saml_entity_id = excluded.saml_entity_id,
				saml_sso_url = excluded.saml_sso_url,
				saml_certificate_pem = excluded.saml_certificate_pem,
				updated_at_iso = excluded.updated_at_iso`,
			)
			.bind(
				identityProvider.tenantId,
				provider.protocol,
				identityProvider.enabled ? 1 : 0,
				provider.protocol === "openIdConnect" ? provider.issuer : null,
				provider.protocol === "openIdConnect" ? provider.clientId : null,
				provider.protocol === "openIdConnect"
					? provider.encryptedClientSecret
					: null,
				provider.protocol === "saml" ? provider.entityId : null,
				provider.protocol === "saml" ? provider.ssoUrl : null,
				provider.protocol === "saml" ? provider.certificatePem : null,
				identityProvider.updatedAtIso,
			)
			.run();
	}

	async deleteByTenantId(tenantId: string) {
		await this.db
			.prepare("DELETE FROM tenant_identity_providers WHERE tenant_id = ?")
			.bind(tenantId)
			.run();
	}
}
