import type { TenantUsage } from "../../../entity/TenantUsage";

export interface TenantUsageRepository {
	add(usage: TenantUsage): Promise<boolean>;
	listByPeriod(
		tenantId: string,
		periodStartIso: string,
	): Promise<TenantUsage[]>;
}
