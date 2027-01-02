import { samlRequestIdAssociatedData } from "../entity/TenantIdentityProvider";
import {
	SIGN_ON_REQUEST_LIFETIME_MILLISECONDS,
	type SamlSignOnRequest,
} from "../entity/TenantSignOnRequest";
import type { Clock } from "./adapter-interface/repository";
import type { TenantIdentityProviderRepository } from "./adapter-interface/repository/TenantIdentityProviderRepository";
import type { TenantSignOnRequestRepository } from "./adapter-interface/repository/TenantSignOnRequestRepository";
import type { SecretCipher } from "./adapter-interface/identityPorts";
import type { SamlGateway } from "./adapter-interface/SamlGateway";
import { samlServiceProviderUrls } from "./samlServiceProviderUrls";

export type SamlSignOnStartResult =
	| { ok: true; redirectUrl: string }
	| { ok: false; reason: "identityProviderDisabled" };

export async function SamlSignOnStart(
	deps: {
		identityProviders: TenantIdentityProviderRepository;
		signOnRequests: TenantSignOnRequestRepository;
		secretCipher: SecretCipher;
		samlGateway: Pick<SamlGateway, "buildAuthnRequestUrl">;
		clock: Clock;
		randomToken: () => string;
		hashToken: (value: string) => Promise<string>;
	},
	input: { tenantId: string; tenantSlug: string; origin: string },
): Promise<SamlSignOnStartResult> {
	const identityProvider = await deps.identityProviders.findByTenantId(
		input.tenantId,
	);
	if (
		!identityProvider?.enabled ||
		identityProvider.provider.protocol !== "saml"
	)
		return { ok: false, reason: "identityProviderDisabled" };
	const { ssoUrl } = identityProvider.provider;
	const urls = samlServiceProviderUrls(input.origin, input.tenantSlug);
	const issuedAtIso = deps.clock.nowIso();

	const state = deps.randomToken();
	const stateHash = await deps.hashToken(state);
	const requestId = `_${deps.randomToken()}`;
	const request: SamlSignOnRequest = {
		protocol: "saml",
		stateHash,
		tenantId: input.tenantId,
		encryptedRequestId: await deps.secretCipher.encrypt(
			requestId,
			samlRequestIdAssociatedData(input.tenantId, stateHash),
		),
		expiresAtIso: new Date(
			Date.parse(issuedAtIso) + SIGN_ON_REQUEST_LIFETIME_MILLISECONDS,
		).toISOString(),
		usedAtIso: null,
	};
	await deps.signOnRequests.save(request);

	const redirectUrl = await deps.samlGateway.buildAuthnRequestUrl({
		ssoUrl,
		requestId,
		issuer: urls.spEntityId,
		acsUrl: urls.acsUrl,
		relayState: state,
		issuedAtIso,
	});
	return { ok: true, redirectUrl };
}
