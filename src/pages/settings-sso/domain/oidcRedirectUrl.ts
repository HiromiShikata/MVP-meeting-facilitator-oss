export function oidcRedirectUrl(origin: string) {
	return `${origin}/api/sso/oidc/callback`;
}
