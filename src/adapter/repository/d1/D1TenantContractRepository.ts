import type {
	TenantContract,
	TenantContractStatus,
} from "../../../domain/entity/TenantContract";
import type { TenantContractRepository } from "../../../domain/usecase/adapter-interface/repository/TenantContractRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	tenant_id: string;
	plan_id: string;
	status: TenantContractStatus;
	current_period_start_iso: string | null;
	current_period_end_iso: string | null;
	cancel_requested_at_iso: string | null;
	deletion_scheduled_at_iso: string | null;
	stripe_customer_id: string | null;
	stripe_subscription_id: string | null;
	last_stripe_event_at_iso: string | null;
	stopped_at_iso: string | null;
	last_subscription_event_at_iso: string | null;
	last_period_event_at_iso: string | null;
	cancel_resumed_at_iso: string | null;
	cancel_request_times_json: string | null;
	revision: number;
};

const COLUMNS =
	"tenant_id, plan_id, status, current_period_start_iso, current_period_end_iso, cancel_requested_at_iso, deletion_scheduled_at_iso, stripe_customer_id, stripe_subscription_id, last_stripe_event_at_iso, stopped_at_iso, last_subscription_event_at_iso, last_period_event_at_iso, cancel_resumed_at_iso, cancel_request_times_json, revision";

const toContract = (row: Row): TenantContract => ({
	tenantId: row.tenant_id,
	planId: row.plan_id,
	status: row.status,
	currentPeriodStartIso: row.current_period_start_iso,
	currentPeriodEndIso: row.current_period_end_iso,
	cancelRequestedAtIso: row.cancel_requested_at_iso,
	deletionScheduledAtIso: row.deletion_scheduled_at_iso,
	stripeCustomerId: row.stripe_customer_id,
	stripeSubscriptionId: row.stripe_subscription_id,
	lastStripeEventAtIso: row.last_stripe_event_at_iso,
	...(row.stopped_at_iso ? { stoppedAtIso: row.stopped_at_iso } : {}),
	...(row.last_subscription_event_at_iso
		? { lastSubscriptionEventAtIso: row.last_subscription_event_at_iso }
		: {}),
	...(row.last_period_event_at_iso
		? { lastPeriodEventAtIso: row.last_period_event_at_iso }
		: {}),
	...(row.cancel_resumed_at_iso
		? { cancelResumedAtIso: row.cancel_resumed_at_iso }
		: {}),
	...(row.cancel_request_times_json && row.cancel_request_times_json !== "[]"
		? { cancelRequestTimesIso: JSON.parse(row.cancel_request_times_json) }
		: {}),
	...(row.revision > 0 ? { revision: row.revision } : {}),
});

export class D1TenantContractRepository implements TenantContractRepository {
	constructor(private readonly db: D1RepositoryDatabase) {}

	async findByTenantId(tenantId: string) {
		const row = await this.db
			.prepare(`SELECT ${COLUMNS} FROM tenant_contracts WHERE tenant_id = ?`)
			.bind(tenantId)
			.first<Row>();
		return row ? toContract(row) : null;
	}

	async listTenantIdsDueForDeletion(nowIso: string) {
		const { results } = await this.db
			.prepare(
				"SELECT tenant_id FROM tenant_contracts WHERE status = 'ended' AND deletion_scheduled_at_iso IS NOT NULL AND deletion_scheduled_at_iso <= ? ORDER BY tenant_id",
			)
			.bind(nowIso)
			.all<{ tenant_id: string }>();
		return results.map((row) => row.tenant_id);
	}

	async save(contract: TenantContract) {
		await this.db
			.prepare(
				`INSERT INTO tenant_contracts (${COLUMNS}) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(tenant_id) DO UPDATE SET plan_id=excluded.plan_id,status=excluded.status,current_period_start_iso=excluded.current_period_start_iso,current_period_end_iso=excluded.current_period_end_iso,cancel_requested_at_iso=excluded.cancel_requested_at_iso,deletion_scheduled_at_iso=excluded.deletion_scheduled_at_iso,stripe_customer_id=excluded.stripe_customer_id,stripe_subscription_id=excluded.stripe_subscription_id,last_stripe_event_at_iso=excluded.last_stripe_event_at_iso,stopped_at_iso=excluded.stopped_at_iso,last_subscription_event_at_iso=excluded.last_subscription_event_at_iso,last_period_event_at_iso=excluded.last_period_event_at_iso,cancel_resumed_at_iso=excluded.cancel_resumed_at_iso,cancel_request_times_json=excluded.cancel_request_times_json,revision=tenant_contracts.revision+1`,
			)
			.bind(
				contract.tenantId,
				contract.planId,
				contract.status,
				contract.currentPeriodStartIso,
				contract.currentPeriodEndIso,
				contract.cancelRequestedAtIso,
				contract.deletionScheduledAtIso,
				contract.stripeCustomerId,
				contract.stripeSubscriptionId,
				contract.lastStripeEventAtIso,
				contract.stoppedAtIso ?? null,
				contract.lastSubscriptionEventAtIso ?? null,
				contract.lastPeriodEventAtIso ?? null,
				contract.cancelResumedAtIso ?? null,
				JSON.stringify(contract.cancelRequestTimesIso ?? []),
				contract.revision ?? 0,
			)
			.run();
	}

	async insertIfAbsent(contract: TenantContract) {
		const row = await this.db
			.prepare(
				`INSERT INTO tenant_contracts (${COLUMNS}) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(tenant_id) DO NOTHING RETURNING tenant_id`,
			)
			.bind(
				contract.tenantId,
				contract.planId,
				contract.status,
				contract.currentPeriodStartIso,
				contract.currentPeriodEndIso,
				contract.cancelRequestedAtIso,
				contract.deletionScheduledAtIso,
				contract.stripeCustomerId,
				contract.stripeSubscriptionId,
				contract.lastStripeEventAtIso,
				contract.stoppedAtIso ?? null,
				contract.lastSubscriptionEventAtIso ?? null,
				contract.lastPeriodEventAtIso ?? null,
				contract.cancelResumedAtIso ?? null,
				JSON.stringify(contract.cancelRequestTimesIso ?? []),
				contract.revision ?? 0,
			)
			.first<{ tenant_id: string }>();
		return row !== null;
	}

	async saveIfLastStripeEventIs(
		contract: TenantContract,
		expectedLastStripeEventAtIso: string | null,
	) {
		const row = await this.db
			.prepare(
				"UPDATE tenant_contracts SET plan_id = ?, status = ?, current_period_start_iso = ?, current_period_end_iso = ?, cancel_requested_at_iso = ?, deletion_scheduled_at_iso = ?, stripe_customer_id = ?, stripe_subscription_id = ?, last_stripe_event_at_iso = ?, stopped_at_iso = ?, last_subscription_event_at_iso = ?, last_period_event_at_iso = ?, cancel_resumed_at_iso = ?, cancel_request_times_json = ?, revision = revision + 1 WHERE tenant_id = ? AND last_stripe_event_at_iso IS ? AND revision = ? RETURNING tenant_id",
			)
			.bind(
				contract.planId,
				contract.status,
				contract.currentPeriodStartIso,
				contract.currentPeriodEndIso,
				contract.cancelRequestedAtIso,
				contract.deletionScheduledAtIso,
				contract.stripeCustomerId,
				contract.stripeSubscriptionId,
				contract.lastStripeEventAtIso,
				contract.stoppedAtIso ?? null,
				contract.lastSubscriptionEventAtIso ?? null,
				contract.lastPeriodEventAtIso ?? null,
				contract.cancelResumedAtIso ?? null,
				JSON.stringify(contract.cancelRequestTimesIso ?? []),
				contract.tenantId,
				expectedLastStripeEventAtIso,
				contract.revision ?? 0,
			)
			.first<{ tenant_id: string }>();
		return row !== null;
	}
}
