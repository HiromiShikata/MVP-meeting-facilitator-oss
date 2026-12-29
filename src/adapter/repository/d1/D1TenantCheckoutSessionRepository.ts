import type { TenantCheckoutSession } from "../../../domain/entity/TenantCheckoutSession";
import type { TenantCheckoutSessionRepository } from "../../../domain/usecase/adapter-interface/repository/TenantCheckoutSessionRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	tenant_id: string;
	plan_id: string;
	attempt_id: string;
	stripe_session_id: string | null;
	started_at_iso: string;
};

const toSession = (row: Row): TenantCheckoutSession => ({
	tenantId: row.tenant_id,
	planId: row.plan_id,
	attemptId: row.attempt_id,
	stripeSessionId: row.stripe_session_id,
	startedAtIso: row.started_at_iso,
});

export class D1TenantCheckoutSessionRepository
	implements TenantCheckoutSessionRepository
{
	constructor(private readonly db: D1RepositoryDatabase) {}

	async findByTenantId(tenantId: string) {
		const row = await this.db
			.prepare(
				"SELECT tenant_id, plan_id, attempt_id, stripe_session_id, started_at_iso FROM tenant_checkout_sessions WHERE tenant_id = ?",
			)
			.bind(tenantId)
			.first<Row>();
		return row ? toSession(row) : null;
	}

	async reserve(
		input: Parameters<TenantCheckoutSessionRepository["reserve"]>[0],
	) {
		const row =
			input.expected === null
				? await this.db
						.prepare(
							"INSERT INTO tenant_checkout_sessions (tenant_id, plan_id, attempt_id, stripe_session_id, started_at_iso) VALUES (?,?,?,NULL,?) ON CONFLICT(tenant_id) DO NOTHING RETURNING tenant_id",
						)
						.bind(
							input.tenantId,
							input.next.planId,
							input.next.attemptId,
							input.next.startedAtIso,
						)
						.first<{ tenant_id: string }>()
				: await this.db
						.prepare(
							"UPDATE tenant_checkout_sessions SET plan_id = ?, attempt_id = ?, stripe_session_id = NULL, started_at_iso = ? WHERE tenant_id = ? AND attempt_id = ? AND stripe_session_id IS ? RETURNING tenant_id",
						)
						.bind(
							input.next.planId,
							input.next.attemptId,
							input.next.startedAtIso,
							input.tenantId,
							input.expected.attemptId,
							input.expected.stripeSessionId,
						)
						.first<{ tenant_id: string }>();
		return row !== null;
	}

	async attachStripeSession(
		input: Parameters<
			TenantCheckoutSessionRepository["attachStripeSession"]
		>[0],
	) {
		const row = await this.db
			.prepare(
				"UPDATE tenant_checkout_sessions SET stripe_session_id = ? WHERE tenant_id = ? AND attempt_id = ? RETURNING tenant_id",
			)
			.bind(input.stripeSessionId, input.tenantId, input.attemptId)
			.first<{ tenant_id: string }>();
		return row !== null;
	}

	async settleStripeSession(
		input: Parameters<
			TenantCheckoutSessionRepository["settleStripeSession"]
		>[0],
	) {
		const row = await this.db
			.prepare(
				"DELETE FROM tenant_checkout_sessions WHERE tenant_id = ? AND stripe_session_id = ? RETURNING tenant_id",
			)
			.bind(input.tenantId, input.stripeSessionId)
			.first<{ tenant_id: string }>();
		return row !== null;
	}
}
