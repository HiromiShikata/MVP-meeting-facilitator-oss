export const apiBasePath = "/api";

export const ssoRoutePaths = {
	start: "/sso/:tenantSlug/start",
	oidcCallback: "/sso/oidc/callback",
	samlAcs: "/sso/saml/acs",
	samlMetadata: "/sso/:tenantSlug/saml/metadata",
} as const;

export const apiUrl = (origin: string, path: string) =>
	`${origin}${apiBasePath}${path}`;
