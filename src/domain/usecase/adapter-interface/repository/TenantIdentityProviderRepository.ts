import type { TenantIdentityProvider } from "../../../entity/TenantIdentityProvider";

export interface TenantIdentityProviderRepository {
	findByTenantId(tenantId: string): Promise<TenantIdentityProvider | null>;
	save(identityProvider: TenantIdentityProvider): Promise<void>;
	deleteByTenantId(tenantId: string): Promise<void>;
}
