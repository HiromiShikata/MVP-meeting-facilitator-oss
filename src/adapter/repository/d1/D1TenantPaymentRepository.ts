import type { TenantPayment } from "../../../domain/entity/TenantPayment";
import type { TenantPaymentRepository } from "../../../domain/usecase/adapter-interface/repository/TenantPaymentRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	stripe_invoice_id: string;
	tenant_id: string;
	stripe_subscription_id: string;
	result: TenantPayment["result"];
	amount_including_tax_yen: number;
	occurred_at_iso: string;
};

export class D1TenantPaymentRepository implements TenantPaymentRepository {
	constructor(private readonly db: D1RepositoryDatabase) {}

	async save(payment: TenantPayment) {
		await this.db
			.prepare(
				"INSERT INTO tenant_payments (stripe_invoice_id, result, tenant_id, stripe_subscription_id, amount_including_tax_yen, occurred_at_iso) VALUES (?,?,?,?,?,?) ON CONFLICT(stripe_invoice_id, result) DO NOTHING",
			)
			.bind(
				payment.stripeInvoiceId,
				payment.result,
				payment.tenantId,
				payment.stripeSubscriptionId,
				payment.amountIncludingTaxYen,
				payment.occurredAtIso,
			)
			.run();
	}

	async listByTenant(tenantId: string) {
		const { results } = await this.db
			.prepare(
				"SELECT stripe_invoice_id, result, tenant_id, stripe_subscription_id, amount_including_tax_yen, occurred_at_iso FROM tenant_payments WHERE tenant_id = ? ORDER BY occurred_at_iso DESC",
			)
			.bind(tenantId)
			.all<Row>();
		return results.map((row) => ({
			stripeInvoiceId: row.stripe_invoice_id,
			tenantId: row.tenant_id,
			stripeSubscriptionId: row.stripe_subscription_id,
			result: row.result,
			amountIncludingTaxYen: row.amount_including_tax_yen,
			occurredAtIso: row.occurred_at_iso,
		}));
	}
}
