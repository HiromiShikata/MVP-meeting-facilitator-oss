import { describe, expect, it } from "vitest";
import type { SamlGateway } from "../../../domain/usecase/adapter-interface/SamlGateway";
import { TenantIdentityProviderSave } from "../../../domain/usecase/TenantIdentityProviderSave";
import {
	InMemoryTenantIdentityProviderRepository,
	InMemoryTenantSignOnRequestRepository,
	InMemoryUsedSamlAssertionRepository,
	ReversibleFakeSecretCipher,
} from "../../../domain/usecase/testing/inMemoryIdentityRepositories";
import { FixedClock } from "../../../domain/usecase/testing/inMemoryRepositories";
import {
	InMemoryTenantContractRepository,
	InMemoryTenantUsageRepository,
} from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import { createOpenIdConnectGateway } from "../../identity/OpenIdConnectHttp";
import { XmlCryptoSamlGateway } from "../../repository/saml/XmlCryptoSamlGateway";
import type { FacilitatorExtraDeps } from "./featureDeps";
import { makeApp, tenant, inMemoryAuditDeps } from "./testApp";

const issuer = "https://idp.example.com";
const samlEntityId = "https://saml.example.com/idp";
const samlSsoUrl = "https://saml.example.com/sso";
const certificatePem =
	"-----BEGIN CERTIFICATE-----\nMIIBplaceholder\n-----END CERTIFICATE-----";
const startPath = `/api/sso/${tenant.slug}/start`;

const discoveryOnly = async (url: string) =>
	url === `${issuer}/.well-known/openid-configuration`
		? new Response(
				JSON.stringify({
					issuer,
					authorization_endpoint: `${issuer}/authorize`,
					token_endpoint: `${issuer}/token`,
					jwks_uri: `${issuer}/jwks`,
				}),
				{ headers: { "content-type": "application/json" } },
			)
		: new Response("not found", { status: 404 });

class FakeSamlGateway implements SamlGateway {
	authnCalls: Parameters<SamlGateway["buildAuthnRequestUrl"]>[0][] = [];
	verifyCalls: Parameters<SamlGateway["verifyResponse"]>[0][] = [];
	private readonly metadataBuilder = new XmlCryptoSamlGateway();
	async buildAuthnRequestUrl(
		input: Parameters<SamlGateway["buildAuthnRequestUrl"]>[0],
	) {
		this.authnCalls.push(input);
		const location = new URL(input.ssoUrl);
		location.searchParams.set("RequestId", input.requestId);
		location.searchParams.set("RelayState", input.relayState);
		return location.toString();
	}
	buildServiceProviderMetadata(input: { entityId: string; acsUrl: string }) {
		return this.metadataBuilder.buildServiceProviderMetadata(input);
	}
	async verifyResponse(input: Parameters<SamlGateway["verifyResponse"]>[0]) {
		this.verifyCalls.push(input);
		return {
			ok: true as const,
			assertionId: "assertion-1",
			email: "member@example.com",
			notOnOrAfterIso: "2026-12-28T00:05:00.000Z",
		};
	}
}

const setup = async (protocol: "openIdConnect" | "saml") => {
	const identityProviders = new InMemoryTenantIdentityProviderRepository();
	const secretCipher = new ReversibleFakeSecretCipher();
	const clock = new FixedClock("2026-12-25T00:00:00.000Z");
	await TenantIdentityProviderSave(
		{ identityProviders, secretCipher, clock },
		protocol === "openIdConnect"
			? {
					tenantId: tenant.id,
					protocol: "openIdConnect",
					enabled: true,
					issuer,
					clientId: "facilitator-client",
					clientSecret: "client-secret",
				}
			: {
					tenantId: tenant.id,
					protocol: "saml",
					enabled: true,
					entityId: samlEntityId,
					ssoUrl: samlSsoUrl,
					certificatePem,
				},
	);
	const samlGateway = new FakeSamlGateway();
	const extra = {
		identity: {
			identityProviders,
			signOnRequests: new InMemoryTenantSignOnRequestRepository(),
			usedSamlAssertions: new InMemoryUsedSamlAssertionRepository(),
			secretCipher,
			oidcGateway: createOpenIdConnectGateway(discoveryOnly),
			samlGateway,
			randomToken: () => "random-token",
			pkceChallenge: async (value: string) => `challenge:${value}`,
		},
		accountSecurity: {},
		audit: inMemoryAuditDeps(),
		operatorErrors: {},
		contracts: new InMemoryTenantContractRepository([]),
		usages: new InMemoryTenantUsageRepository([]),
		plans: [],
		paidSignUp: { signUp: {}, billing: {} },
	} as never as FacilitatorExtraDeps;
	const app = makeApp({}, { extra });
	return { app, samlGateway };
};

describe("SSO routes in the assembled application", () => {
	it("serves the OpenID Connect redirect address that the sign-in gives the identity provider", async () => {
		const { app } = await setup("openIdConnect");
		const start = await app.request(startPath);
		expect(start.status).toBe(302);
		const authorization = new URL(start.headers.get("location") ?? "");
		const redirectUri = new URL(
			authorization.searchParams.get("redirect_uri") ?? "",
		);
		const state = authorization.searchParams.get("state") ?? "";
		const callback = await app.request(
			`${redirectUri.pathname}?code=code-1&state=${state}`,
		);
		expect(callback.status).toBe(302);
		expect(callback.headers.get("location")).toMatch(/^\/login\?error=sso/);
	});

	it("serves the SAML metadata address whose entity id and ACS location match the ones used to check a response", async () => {
		const { app, samlGateway } = await setup("saml");
		const start = await app.request(startPath);
		expect(start.status).toBe(302);
		const authnCall = samlGateway.authnCalls[0];
		const metadata = await app.request(new URL(authnCall.issuer).pathname);
		expect(metadata.status).toBe(200);
		const xml = await metadata.text();
		expect(xml).toContain(`entityID="${authnCall.issuer}"`);
		expect(xml).toContain(`Location="${authnCall.acsUrl}"`);

		const relayState =
			new URL(start.headers.get("location") ?? "").searchParams.get(
				"RelayState",
			) ?? "";
		const acs = await app.request(new URL(authnCall.acsUrl).pathname, {
			method: "POST",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				SAMLResponse: "signed-response",
				RelayState: relayState,
			}).toString(),
		});
		expect(acs.status).toBe(302);
		expect(samlGateway.verifyCalls[0]).toMatchObject({
			audience: authnCall.issuer,
			acsUrl: authnCall.acsUrl,
		});
	});
});
