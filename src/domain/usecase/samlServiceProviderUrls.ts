import { apiUrl, ssoRoutePaths } from "./apiPaths";

export const samlServiceProviderUrls = (
	origin: string,
	tenantSlug: string,
) => ({
	spEntityId: apiUrl(origin, `/sso/${tenantSlug}/saml/metadata`),
	acsUrl: apiUrl(origin, ssoRoutePaths.samlAcs),
});
