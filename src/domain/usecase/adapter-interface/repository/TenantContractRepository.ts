import type { TenantContract } from "../../../entity/TenantContract";

export interface TenantContractRepository {
	findByTenantId(tenantId: string): Promise<TenantContract | null>;
	save(contract: TenantContract): Promise<void>;
	insertIfAbsent(contract: TenantContract): Promise<boolean>;
	saveIfLastStripeEventIs(
		contract: TenantContract,
		expectedLastStripeEventAtIso: string | null,
	): Promise<boolean>;
	listTenantIdsDueForDeletion(nowIso: string): Promise<string[]>;
}
