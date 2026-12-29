import type { TenantPayment } from "../../../entity/TenantPayment";

export interface TenantPaymentRepository {
	save(payment: TenantPayment): Promise<void>;
	listByTenant(tenantId: string): Promise<TenantPayment[]>;
}
