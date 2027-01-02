import type { TenantAuditLog } from "../entity/TenantAuditLog";
import type { Clock } from "./adapter-interface/repository";
import type { TenantAuditLogRepository } from "./adapter-interface/repository/TenantAuditLogRepository";

export async function TenantAuditLogRecord(
	deps: {
		auditLogs: TenantAuditLogRepository;
		clock: Clock;
		newId: () => string;
	},
	input: Omit<TenantAuditLog, "id" | "occurredAtIso">,
): Promise<TenantAuditLog> {
	const log: TenantAuditLog = {
		id: deps.newId(),
		occurredAtIso: deps.clock.nowIso(),
		...input,
	};
	await deps.auditLogs.append(log);
	return log;
}
