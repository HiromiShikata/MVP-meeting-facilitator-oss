import type { TenantStripeEventRecord } from "../../../domain/entity/TenantStripeEvent";
import type { TenantStripeEventRepository } from "../../../domain/usecase/adapter-interface/repository/TenantStripeEventRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

export class D1TenantStripeEventRepository
	implements TenantStripeEventRepository
{
	constructor(private readonly db: D1RepositoryDatabase) {}

	async hasProcessed(eventId: string) {
		const row = await this.db
			.prepare("SELECT event_id FROM tenant_stripe_events WHERE event_id = ?")
			.bind(eventId)
			.first<{ event_id: string }>();
		return row !== null;
	}

	async markProcessed(record: TenantStripeEventRecord) {
		const row = await this.db
			.prepare(
				"INSERT INTO tenant_stripe_events (event_id, tenant_id, processed_at_iso) VALUES (?,?,?) ON CONFLICT(event_id) DO NOTHING RETURNING event_id",
			)
			.bind(record.eventId, record.tenantId, record.processedAtIso)
			.first<{ event_id: string }>();
		return row !== null;
	}
}
