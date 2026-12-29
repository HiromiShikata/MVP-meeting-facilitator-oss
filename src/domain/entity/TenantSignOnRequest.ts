export type OpenIdConnectSignOnRequest = {
	stateHash: string;
	tenantId: string;
	nonceHash: string;
	encryptedPkceVerifier: string;
	expiresAtIso: string;
	usedAtIso: string | null;
};

export type SamlSignOnRequest = {
	protocol: "saml";
	stateHash: string;
	tenantId: string;
	encryptedRequestId: string;
	expiresAtIso: string;
	usedAtIso: string | null;
};

export type TenantSignOnRequest =
	OpenIdConnectSignOnRequest | SamlSignOnRequest;

export const isSamlSignOnRequest = (
	request: TenantSignOnRequest,
): request is SamlSignOnRequest => "protocol" in request;

export const SIGN_ON_REQUEST_LIFETIME_MILLISECONDS = 10 * 60 * 1000;
