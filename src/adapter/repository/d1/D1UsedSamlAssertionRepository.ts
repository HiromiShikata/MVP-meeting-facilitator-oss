import type { UsedSamlAssertionRepository } from "../../../domain/usecase/adapter-interface/repository/UsedSamlAssertionRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

export class D1UsedSamlAssertionRepository
	implements UsedSamlAssertionRepository
{
	constructor(private readonly db: D1RepositoryDatabase) {}

	async markUsed(input: {
		tenantId: string;
		assertionId: string;
		usedAtIso: string;
		notOnOrAfterIso: string;
	}) {
		const row = await this.db
			.prepare(
				`INSERT INTO used_saml_assertions (tenant_id, assertion_id, used_at_iso, not_on_or_after_iso)
				VALUES (?, ?, ?, ?)
				ON CONFLICT(tenant_id, assertion_id) DO NOTHING
				RETURNING assertion_id`,
			)
			.bind(
				input.tenantId,
				input.assertionId,
				input.usedAtIso,
				input.notOnOrAfterIso,
			)
			.first<{ assertion_id: string }>();
		return row !== null;
	}
}
