import { identityProviderSecretAssociatedData } from "../entity/TenantIdentityProvider";
import type { Tenant } from "../entity/Tenant";
import type {
	Clock,
	SessionRepository,
	TenantRepository,
	UserRepository,
} from "./adapter-interface/repository";
import type { TenantIdentityProviderRepository } from "./adapter-interface/repository/TenantIdentityProviderRepository";
import type { TenantSignOnRequestRepository } from "./adapter-interface/repository/TenantSignOnRequestRepository";
import { isSamlSignOnRequest } from "../entity/TenantSignOnRequest";
import type {
	OpenIdConnectGateway,
	OpenIdConnectIdTokenRejection,
	SecretCipher,
} from "./adapter-interface/identityPorts";
import { TenantSignOnUserResolve } from "./TenantSignOnUserResolve";

export type OpenIdConnectSignOnCompleteResult =
	| { ok: true; sessionToken: string; userId: string }
	| {
			ok: false;
			reason:
				| "unknownRequest"
				| "requestAlreadyUsed"
				| "requestExpired"
				| "identityProviderDisabled"
				| "identityProviderChanged"
				| "tenantNotFound"
				| "idTokenRejected"
				| "nonceMismatch"
				| "emailNotVerified"
				| "invitationRequired"
				| "userSuspended"
				| "tenantStopped";
			idTokenRejection?: OpenIdConnectIdTokenRejection;
	  };

export async function OpenIdConnectSignOnComplete(
	deps: {
		identityProviders: TenantIdentityProviderRepository;
		signOnRequests: TenantSignOnRequestRepository;
		tenants: TenantRepository;
		users: UserRepository;
		sessions: SessionRepository;
		secretCipher: SecretCipher;
		gateway: OpenIdConnectGateway;
		clock: Clock;
		newSessionToken: () => string;
		hashToken: (value: string) => Promise<string>;
		redirectUri: string;
	},
	input: { state: string; code: string },
): Promise<OpenIdConnectSignOnCompleteResult> {
	const nowIso = deps.clock.nowIso();
	const request = await deps.signOnRequests.findByStateHash(
		await deps.hashToken(input.state),
	);
	if (!request || isSamlSignOnRequest(request))
		return { ok: false, reason: "unknownRequest" };
	if (request.usedAtIso !== null)
		return { ok: false, reason: "requestAlreadyUsed" };
	if (Date.parse(request.expiresAtIso) <= Date.parse(nowIso))
		return { ok: false, reason: "requestExpired" };
	if (!(await deps.signOnRequests.markUsed(request.stateHash, nowIso)))
		return { ok: false, reason: "requestAlreadyUsed" };

	const identityProvider = await deps.identityProviders.findByTenantId(
		request.tenantId,
	);
	if (!identityProvider?.enabled)
		return { ok: false, reason: "identityProviderDisabled" };
	if (identityProvider.provider.protocol !== "openIdConnect")
		return { ok: false, reason: "identityProviderChanged" };
	const { issuer, clientId, encryptedClientSecret } = identityProvider.provider;
	const associatedData = identityProviderSecretAssociatedData(
		request.tenantId,
		issuer,
		clientId,
	);
	const codeVerifier = await deps.secretCipher.decrypt(
		request.encryptedPkceVerifier,
		associatedData,
	);
	const clientSecret = await deps.secretCipher.decrypt(
		encryptedClientSecret,
		associatedData,
	);
	if (codeVerifier === null || clientSecret === null)
		return { ok: false, reason: "identityProviderChanged" };

	const tenant: Tenant | undefined = (await deps.tenants.list()).find(
		(candidate) => candidate.id === request.tenantId,
	);
	if (!tenant) return { ok: false, reason: "tenantNotFound" };

	const metadata = await deps.gateway.discover(issuer);
	const { idToken } = await deps.gateway.exchangeCode({
		tokenEndpoint: metadata.tokenEndpoint,
		code: input.code,
		codeVerifier,
		clientId,
		clientSecret,
		redirectUri: deps.redirectUri,
	});
	const verification = await deps.gateway.verifyIdToken({
		idToken,
		jwksUri: metadata.jwksUri,
		issuer,
		clientId,
		nowSeconds: Math.floor(Date.parse(nowIso) / 1000),
	});
	if (!verification.ok)
		return {
			ok: false,
			reason: "idTokenRejected",
			idTokenRejection: verification.reason,
		};
	const { claims } = verification;
	if (
		claims.nonce === null ||
		(await deps.hashToken(claims.nonce)) !== request.nonceHash
	)
		return { ok: false, reason: "nonceMismatch" };
	if (claims.email === null || !claims.emailVerified)
		return { ok: false, reason: "emailNotVerified" };

	const resolved = await TenantSignOnUserResolve(
		{
			users: deps.users,
			sessions: deps.sessions,
			clock: deps.clock,
			newSessionToken: deps.newSessionToken,
			hashToken: deps.hashToken,
		},
		{ tenant, verifiedEmail: claims.email },
	);
	return resolved.ok ? resolved : { ok: false, reason: resolved.reason };
}
