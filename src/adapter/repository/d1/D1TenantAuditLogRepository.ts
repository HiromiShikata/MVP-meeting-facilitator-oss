import type {
	TenantAuditAction,
	TenantAuditLog,
	TenantAuditTargetType,
} from "../../../domain/entity/TenantAuditLog";
import type {
	TenantAuditLogQuery,
	TenantAuditLogRepository,
} from "../../../domain/usecase/adapter-interface/repository/TenantAuditLogRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	id: string;
	tenant_id: string;
	user_id: string | null;
	action: TenantAuditAction;
	target_type: TenantAuditTargetType;
	target_id: string | null;
	occurred_at_iso: string;
	client_ip: string | null;
};

const toLog = (row: Row): TenantAuditLog => ({
	id: row.id,
	tenantId: row.tenant_id,
	userId: row.user_id,
	action: row.action,
	targetType: row.target_type,
	targetId: row.target_id,
	occurredAtIso: row.occurred_at_iso,
	clientIp: row.client_ip,
});

export class D1TenantAuditLogRepository implements TenantAuditLogRepository {
	constructor(private readonly db: D1RepositoryDatabase) {}

	async append(log: TenantAuditLog) {
		await this.db
			.prepare(
				"INSERT INTO tenant_audit_logs (id, tenant_id, user_id, action, target_type, target_id, occurred_at_iso, client_ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
			)
			.bind(
				log.id,
				log.tenantId,
				log.userId,
				log.action,
				log.targetType,
				log.targetId,
				log.occurredAtIso,
				log.clientIp,
			)
			.run();
	}

	async list(query: TenantAuditLogQuery) {
		const result = await this.db
			.prepare(
				`SELECT id, tenant_id, user_id, action, target_type, target_id, occurred_at_iso, client_ip
				FROM tenant_audit_logs
				WHERE tenant_id = ?
					AND (? IS NULL OR user_id = ?)
					AND (? IS NULL OR occurred_at_iso >= ?)
					AND (? IS NULL OR occurred_at_iso <= ?)
					AND (? IS NULL OR (occurred_at_iso, id) < (SELECT occurred_at_iso, id FROM tenant_audit_logs WHERE id = ? AND tenant_id = ?))
				ORDER BY occurred_at_iso DESC, id DESC
				LIMIT ?`,
			)
			.bind(
				query.tenantId,
				query.userId,
				query.userId,
				query.fromIso,
				query.fromIso,
				query.toIso,
				query.toIso,
				query.afterId,
				query.afterId,
				query.tenantId,
				query.limit,
			)
			.all<Row>();
		return result.results.map(toLog);
	}
}
