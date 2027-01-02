export type OpenIdConnectIdentityProvider = {
	protocol: "openIdConnect";
	issuer: string;
	clientId: string;
	encryptedClientSecret: string;
};

export type SamlIdentityProvider = {
	protocol: "saml";
	entityId: string;
	ssoUrl: string;
	certificatePem: string;
};

export type TenantIdentityProvider = {
	tenantId: string;
	enabled: boolean;
	updatedAtIso: string;
	provider: OpenIdConnectIdentityProvider | SamlIdentityProvider;
};

export type OpenIdConnectIdentityProviderView = {
	protocol: "openIdConnect";
	enabled: boolean;
	issuer: string;
	clientId: string;
	updatedAtIso: string;
};

export type SamlIdentityProviderView = {
	protocol: "saml";
	enabled: boolean;
	entityId: string;
	ssoUrl: string;
	certificatePem: string;
	updatedAtIso: string;
};

export type TenantIdentityProviderView =
	OpenIdConnectIdentityProviderView | SamlIdentityProviderView;

export const toTenantIdentityProviderView = (
	identityProvider: TenantIdentityProvider,
): TenantIdentityProviderView =>
	identityProvider.provider.protocol === "openIdConnect"
		? {
				protocol: "openIdConnect",
				enabled: identityProvider.enabled,
				issuer: identityProvider.provider.issuer,
				clientId: identityProvider.provider.clientId,
				updatedAtIso: identityProvider.updatedAtIso,
			}
		: {
				protocol: "saml",
				enabled: identityProvider.enabled,
				entityId: identityProvider.provider.entityId,
				ssoUrl: identityProvider.provider.ssoUrl,
				certificatePem: identityProvider.provider.certificatePem,
				updatedAtIso: identityProvider.updatedAtIso,
			};

export const identityProviderSecretAssociatedData = (
	tenantId: string,
	issuer: string,
	clientId: string,
): string => JSON.stringify([tenantId, issuer, clientId]);

export const samlRequestIdAssociatedData = (
	tenantId: string,
	stateHash: string,
): string => JSON.stringify(["saml-request-id", tenantId, stateHash]);
