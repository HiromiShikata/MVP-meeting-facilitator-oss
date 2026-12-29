export function samlEndpointUrls(origin: string, tenantSlug: string) {
	return {
		metadataUrl: `${origin}/api/sso/${tenantSlug}/saml/metadata`,
		acsUrl: `${origin}/api/sso/saml/acs`,
	};
}
