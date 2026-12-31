import { parseExternalHttpsUrl } from "../entity/ExternalHttpsUrl";
import {
	identityProviderSecretAssociatedData,
	toTenantIdentityProviderView,
	type TenantIdentityProvider,
	type TenantIdentityProviderView,
} from "../entity/TenantIdentityProvider";
import type { Clock } from "./adapter-interface/repository";
import type { TenantIdentityProviderRepository } from "./adapter-interface/repository/TenantIdentityProviderRepository";
import type { SecretCipher } from "./adapter-interface/identityPorts";

export type TenantIdentityProviderSaveInput =
	| {
			tenantId: string;
			protocol: "openIdConnect";
			enabled: boolean;
			issuer: string;
			clientId: string;
			clientSecret: string;
	  }
	| {
			tenantId: string;
			protocol: "saml";
			enabled: boolean;
			entityId: string;
			ssoUrl: string;
			certificatePem: string;
	  };

export type TenantIdentityProviderSaveResult =
	| { ok: true; identityProvider: TenantIdentityProviderView }
	| {
			ok: false;
			reason:
				| "invalidIssuerUrl"
				| "invalidClientId"
				| "invalidClientSecret"
				| "invalidSamlEntityId"
				| "invalidSamlSsoUrl"
				| "invalidSamlCertificate";
	  };

async function findKeptEncryptedClientSecret(
	identityProviders: TenantIdentityProviderRepository,
	tenantId: string,
	issuer: string,
	clientId: string,
): Promise<string | null> {
	const stored = await identityProviders.findByTenantId(tenantId);
	if (stored === null || stored.provider.protocol !== "openIdConnect")
		return null;
	if (
		stored.provider.issuer !== issuer ||
		stored.provider.clientId !== clientId
	)
		return null;
	return stored.provider.encryptedClientSecret;
}

export async function TenantIdentityProviderSave(
	deps: {
		identityProviders: TenantIdentityProviderRepository;
		secretCipher: SecretCipher;
		clock: Clock;
	},
	input: TenantIdentityProviderSaveInput,
): Promise<TenantIdentityProviderSaveResult> {
	const updatedAtIso = deps.clock.nowIso();
	if (input.protocol === "saml") {
		const entityId = input.entityId.trim();
		const ssoUrl = input.ssoUrl.trim();
		const certificatePem = input.certificatePem.trim();
		if (entityId === "") return { ok: false, reason: "invalidSamlEntityId" };
		if (parseExternalHttpsUrl(ssoUrl).ok === false)
			return { ok: false, reason: "invalidSamlSsoUrl" };
		if (!certificatePem.includes("-----BEGIN CERTIFICATE-----"))
			return { ok: false, reason: "invalidSamlCertificate" };
		const identityProvider: TenantIdentityProvider = {
			tenantId: input.tenantId,
			enabled: input.enabled,
			updatedAtIso,
			provider: { protocol: "saml", entityId, ssoUrl, certificatePem },
		};
		await deps.identityProviders.save(identityProvider);
		return {
			ok: true,
			identityProvider: toTenantIdentityProviderView(identityProvider),
		};
	}

	const issuer = input.issuer.trim();
	const clientId = input.clientId.trim();
	if (parseExternalHttpsUrl(issuer).ok === false)
		return { ok: false, reason: "invalidIssuerUrl" };
	if (clientId === "") return { ok: false, reason: "invalidClientId" };

	const encryptedClientSecret =
		input.clientSecret === ""
			? await findKeptEncryptedClientSecret(
					deps.identityProviders,
					input.tenantId,
					issuer,
					clientId,
				)
			: await deps.secretCipher.encrypt(
					input.clientSecret,
					identityProviderSecretAssociatedData(
						input.tenantId,
						issuer,
						clientId,
					),
				);
	if (encryptedClientSecret === null)
		return { ok: false, reason: "invalidClientSecret" };

	const identityProvider: TenantIdentityProvider = {
		tenantId: input.tenantId,
		enabled: input.enabled,
		updatedAtIso,
		provider: {
			protocol: "openIdConnect",
			issuer,
			clientId,
			encryptedClientSecret,
		},
	};
	await deps.identityProviders.save(identityProvider);
	return {
		ok: true,
		identityProvider: toTenantIdentityProviderView(identityProvider),
	};
}
