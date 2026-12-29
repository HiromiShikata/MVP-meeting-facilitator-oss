import {
	toTenantIdentityProviderView,
	type TenantIdentityProviderView,
} from "../entity/TenantIdentityProvider";
import type { TenantIdentityProviderRepository } from "./adapter-interface/repository/TenantIdentityProviderRepository";

export async function TenantIdentityProviderFind(
	deps: { identityProviders: TenantIdentityProviderRepository },
	input: { tenantId: string },
): Promise<TenantIdentityProviderView | null> {
	const identityProvider = await deps.identityProviders.findByTenantId(
		input.tenantId,
	);
	return identityProvider
		? toTenantIdentityProviderView(identityProvider)
		: null;
}
