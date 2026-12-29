import { facilitatorApiClient } from "../../../../adapter/repository/http/facilitatorApiClient";
import type {
	IdentityProviderInput,
	IdentityProviderView,
} from "../../domain/identityProvider";

export const getIdentityProvider = () =>
	facilitatorApiClient<IdentityProviderView>("/tenant/identity-provider");

export const saveIdentityProvider = (input: IdentityProviderInput) =>
	facilitatorApiClient<IdentityProviderView>("/tenant/identity-provider", {
		method: "PUT",
		body: JSON.stringify(input),
	});

export const getCurrentTenantSlug = () =>
	facilitatorApiClient<{ tenantSlug: string }>("/me");
