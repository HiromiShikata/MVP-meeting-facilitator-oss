import { samlRequestIdAssociatedData } from "../entity/TenantIdentityProvider";
import { isSamlSignOnRequest } from "../entity/TenantSignOnRequest";
import type {
	Clock,
	SessionRepository,
	TenantRepository,
	UserRepository,
} from "./adapter-interface/repository";
import type { TenantIdentityProviderRepository } from "./adapter-interface/repository/TenantIdentityProviderRepository";
import type { TenantSignOnRequestRepository } from "./adapter-interface/repository/TenantSignOnRequestRepository";
import type { UsedSamlAssertionRepository } from "./adapter-interface/repository/UsedSamlAssertionRepository";
import type { SecretCipher } from "./adapter-interface/identityPorts";
import type { SamlGateway } from "./adapter-interface/SamlGateway";
import { samlServiceProviderUrls } from "./samlServiceProviderUrls";
import { TenantSignOnUserResolve } from "./TenantSignOnUserResolve";

export type SamlResponseRejection = Extract<
	Awaited<ReturnType<SamlGateway["verifyResponse"]>>,
	{ ok: false }
>["reason"];

export type SamlSignOnCompleteResult =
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
				| "samlResponseRejected"
				| "assertionReplayed"
				| "invitationRequired"
				| "userSuspended"
				| "tenantStopped";
			samlRejection?: SamlResponseRejection;
	  };

export async function SamlSignOnComplete(
	deps: {
		identityProviders: TenantIdentityProviderRepository;
		signOnRequests: TenantSignOnRequestRepository;
		usedAssertions: UsedSamlAssertionRepository;
		tenants: TenantRepository;
		users: UserRepository;
		sessions: SessionRepository;
		secretCipher: SecretCipher;
		samlGateway: Pick<SamlGateway, "verifyResponse">;
		clock: Clock;
		newSessionToken: () => string;
		hashToken: (value: string) => Promise<string>;
	},
	input: { origin: string; relayState: string; samlResponseBase64: string },
): Promise<SamlSignOnCompleteResult> {
	const nowIso = deps.clock.nowIso();
	const request = await deps.signOnRequests.findByStateHash(
		await deps.hashToken(input.relayState),
	);
	if (!request || !isSamlSignOnRequest(request))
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
	if (identityProvider.provider.protocol !== "saml")
		return { ok: false, reason: "identityProviderChanged" };
	const { entityId, certificatePem } = identityProvider.provider;

	const requestId = await deps.secretCipher.decrypt(
		request.encryptedRequestId,
		samlRequestIdAssociatedData(request.tenantId, request.stateHash),
	);
	if (requestId === null)
		return { ok: false, reason: "identityProviderChanged" };

	const tenant = (await deps.tenants.list()).find(
		(candidate) => candidate.id === request.tenantId,
	);
	if (!tenant) return { ok: false, reason: "tenantNotFound" };
	const urls = samlServiceProviderUrls(input.origin, tenant.slug);

	const verification = await deps.samlGateway.verifyResponse({
		samlResponseBase64: input.samlResponseBase64,
		identityProviderEntityId: entityId,
		certificatePem,
		audience: urls.spEntityId,
		acsUrl: urls.acsUrl,
		expectedRequestId: requestId,
		nowIso,
	});
	if (!verification.ok)
		return {
			ok: false,
			reason: "samlResponseRejected",
			samlRejection: verification.reason,
		};
	if (
		!(await deps.usedAssertions.markUsed({
			tenantId: tenant.id,
			assertionId: verification.assertionId,
			usedAtIso: nowIso,
			notOnOrAfterIso: verification.notOnOrAfterIso,
		}))
	)
		return { ok: false, reason: "assertionReplayed" };

	const resolved = await TenantSignOnUserResolve(
		{
			users: deps.users,
			sessions: deps.sessions,
			clock: deps.clock,
			newSessionToken: deps.newSessionToken,
			hashToken: deps.hashToken,
		},
		{ tenant, verifiedEmail: verification.email },
	);
	return resolved.ok ? resolved : { ok: false, reason: resolved.reason };
}
