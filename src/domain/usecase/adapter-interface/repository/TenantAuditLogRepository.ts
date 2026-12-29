import type { TenantAuditLog } from "../../../entity/TenantAuditLog";
export type TenantAuditLogQuery = {
	tenantId: string;
	fromIso: string | null;
	toIso: string | null;
	userId: string | null;
	afterId: string | null;
	limit: number;
};
export interface TenantAuditLogRepository {
	append(log: TenantAuditLog): Promise<void>;
	list(query: TenantAuditLogQuery): Promise<TenantAuditLog[]>;
}
