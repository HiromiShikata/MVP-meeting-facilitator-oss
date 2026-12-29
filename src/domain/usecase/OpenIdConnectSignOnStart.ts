import { identityProviderSecretAssociatedData } from "../entity/TenantIdentityProvider";
import { SIGN_ON_REQUEST_LIFETIME_MILLISECONDS } from "../entity/TenantSignOnRequest";
import type { Clock } from "./adapter-interface/repository";
import type { TenantIdentityProviderRepository } from "./adapter-interface/repository/TenantIdentityProviderRepository";
import type { TenantSignOnRequestRepository } from "./adapter-interface/repository/TenantSignOnRequestRepository";
import type {
	OpenIdConnectGateway,
	SecretCipher,
} from "./adapter-interface/identityPorts";

export type OpenIdConnectSignOnStartResult =
	| { ok: true; authorizationUrl: string }
	| { ok: false; reason: "identityProviderDisabled" };

export async function OpenIdConnectSignOnStart(
	deps: {
		identityProviders: TenantIdentityProviderRepository;
		signOnRequests: TenantSignOnRequestRepository;
		secretCipher: SecretCipher;
		gateway: Pick<OpenIdConnectGateway, "discover">;
		clock: Clock;
		randomToken: () => string;
		hashToken: (value: string) => Promise<string>;
		pkceChallenge: (codeVerifier: string) => Promise<string>;
		redirectUri: string;
	},
	input: { tenantId: string },
): Promise<OpenIdConnectSignOnStartResult> {
	const identityProvider = await deps.identityProviders.findByTenantId(
		input.tenantId,
	);
	if (
		!identityProvider?.enabled ||
		identityProvider.provider.protocol !== "openIdConnect"
	)
		return { ok: false, reason: "identityProviderDisabled" };
	const { issuer, clientId } = identityProvider.provider;
	const metadata = await deps.gateway.discover(issuer);

	const state = deps.randomToken();
	const nonce = deps.randomToken();
	const codeVerifier = deps.randomToken();
	await deps.signOnRequests.save({
		stateHash: await deps.hashToken(state),
		tenantId: input.tenantId,
		nonceHash: await deps.hashToken(nonce),
		encryptedPkceVerifier: await deps.secretCipher.encrypt(
			codeVerifier,
			identityProviderSecretAssociatedData(input.tenantId, issuer, clientId),
		),
		expiresAtIso: new Date(
			Date.parse(deps.clock.nowIso()) + SIGN_ON_REQUEST_LIFETIME_MILLISECONDS,
		).toISOString(),
		usedAtIso: null,
	});

	const authorizationUrl = new URL(metadata.authorizationEndpoint);
	authorizationUrl.searchParams.set("response_type", "code");
	authorizationUrl.searchParams.set("client_id", clientId);
	authorizationUrl.searchParams.set("redirect_uri", deps.redirectUri);
	authorizationUrl.searchParams.set("scope", "openid email profile");
	authorizationUrl.searchParams.set("state", state);
	authorizationUrl.searchParams.set("nonce", nonce);
	authorizationUrl.searchParams.set(
		"code_challenge",
		await deps.pkceChallenge(codeVerifier),
	);
	authorizationUrl.searchParams.set("code_challenge_method", "S256");
	return { ok: true, authorizationUrl: authorizationUrl.toString() };
}
