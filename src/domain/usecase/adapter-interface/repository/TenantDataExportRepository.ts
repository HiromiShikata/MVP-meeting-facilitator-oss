import type { TenantDataExport } from "../../../entity/TenantDataExport";
export interface TenantDataExportRepository {
	save(dataExport: TenantDataExport): Promise<void>;
	findById(tenantId: string, id: string): Promise<TenantDataExport | null>;
	listByTenant(tenantId: string): Promise<TenantDataExport[]>;
}
