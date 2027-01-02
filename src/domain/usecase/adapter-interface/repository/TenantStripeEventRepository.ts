import type { TenantStripeEventRecord } from "../../../entity/TenantStripeEvent";

export interface TenantStripeEventRepository {
	hasProcessed(eventId: string): Promise<boolean>;
	markProcessed(record: TenantStripeEventRecord): Promise<boolean>;
}
