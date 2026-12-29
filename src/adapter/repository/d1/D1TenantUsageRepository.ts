import type { TenantUsage } from "../../../domain/entity/TenantUsage";
import type { TenantUsageRepository } from "../../../domain/usecase/adapter-interface/repository/TenantUsageRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	tenant_id: string;
	period_start_iso: string;
	meeting_id: string;
	used_minutes: number;
};

export class D1TenantUsageRepository implements TenantUsageRepository {
	constructor(private readonly db: D1RepositoryDatabase) {}

	async add(usage: TenantUsage) {
		const { results } = await this.db
			.prepare(
				"INSERT INTO tenant_usages (tenant_id, period_start_iso, meeting_id, used_minutes) VALUES (?,?,?,?) ON CONFLICT(tenant_id, period_start_iso, meeting_id) DO NOTHING RETURNING meeting_id",
			)
			.bind(
				usage.tenantId,
				usage.periodStartIso,
				usage.meetingId,
				usage.usedMinutes,
			)
			.all<{ meeting_id: string }>();
		return results.length === 1;
	}

	async listByPeriod(tenantId: string, periodStartIso: string) {
		const { results } = await this.db
			.prepare(
				"SELECT tenant_id, period_start_iso, meeting_id, used_minutes FROM tenant_usages WHERE tenant_id = ? AND period_start_iso = ?",
			)
			.bind(tenantId, periodStartIso)
			.all<Row>();
		return results.map((row) => ({
			tenantId: row.tenant_id,
			periodStartIso: row.period_start_iso,
			meetingId: row.meeting_id,
			usedMinutes: row.used_minutes,
		}));
	}
}
