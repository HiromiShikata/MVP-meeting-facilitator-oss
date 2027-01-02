import { describe, expect, it } from "vitest";
import type { SamlGateway } from "../../../domain/usecase/adapter-interface/SamlGateway";
import {
	InMemoryTenantIdentityProviderRepository,
	InMemoryTenantSignOnRequestRepository,
	InMemoryUsedSamlAssertionRepository,
	ReversibleFakeSecretCipher,
} from "../../../domain/usecase/testing/inMemoryIdentityRepositories";
import { TenantIdentityProviderSave } from "../../../domain/usecase/TenantIdentityProviderSave";
import {
	InMemoryOperatorErrorStateRepository,
	FixedClock,
} from "../../../domain/usecase/testDoubles";
import {
	InMemoryTenantContractRepository,
	InMemoryTenantUsageRepository,
} from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import { createOpenIdConnectGateway } from "../../identity/OpenIdConnectHttp";
import type { FacilitatorExtraDeps } from "./featureDeps";
import { makeApp, tenant } from "./testApp";

const secretValue = "client-secret-value";
const authCodeValue = "auth-code-123";

const failingDiscovery = async () =>
	new Response("upstream unavailable", { status: 500 });

const rejectingSamlGateway: SamlGateway = {
	async buildAuthnRequestUrl(input) {
		const location = new URL(input.ssoUrl);
		location.searchParams.set("RelayState", input.relayState);
		return location.toString();
	},
	buildServiceProviderMetadata: () => "<EntityDescriptor/>",
	async verifyResponse() {
		return { ok: false as const, reason: "signatureInvalid" } as never;
	},
};

const operatorMail = () => {
	const sent: { to: string; subject: string; text: string }[] = [];
	return {
		sent,
		async send(message: { to: string; subject: string; text: string }) {
			sent.push(message);
		},
	};
};

const extraWith = (
	mail: ReturnType<typeof operatorMail>,
	identityProviders = new InMemoryTenantIdentityProviderRepository(),
) =>
	({
		identity: {
			identityProviders,
			signOnRequests: new InMemoryTenantSignOnRequestRepository(),
			usedSamlAssertions: new InMemoryUsedSamlAssertionRepository(),
			secretCipher: new ReversibleFakeSecretCipher(),
			oidcGateway: createOpenIdConnectGateway(failingDiscovery),
			samlGateway: rejectingSamlGateway,
			randomToken: () => "random-token",
			pkceChallenge: async (value: string) => `challenge:${value}`,
		},
		accountSecurity: {},
		audit: {},
		operatorErrors: {
			states: new InMemoryOperatorErrorStateRepository(),
			mailSender: mail,
			operatorEmail: "operator@example.com",
		},
		contracts: new InMemoryTenantContractRepository([]),
		usages: new InMemoryTenantUsageRepository([]),
		plans: [],
		paidSignUp: { signUp: {}, billing: {} },
	}) as never as FacilitatorExtraDeps;

const googleCallback = (query: string) => ({
	path: `/api/auth/google/callback?${query}`,
	init: {
		headers: {
			cookie:
				"facilitator_google_state=state-value; facilitator_google_verifier=verifier-value",
		},
	},
});

const googleOAuth = (exchangeCode: () => Promise<unknown>) => ({
	clientId: "google-client",
	clientSecret: secretValue,
	identityRepository: { exchangeCode },
});

describe("provider failures reach the operator and the user is still redirected", () => {
	it.each([
		{
			label: "the token exchange with Google fails",
			notified: "GoogleSignInProviderFailure",
			request: googleCallback(`code=${authCodeValue}&state=state-value`),
			exchangeCode: async () => {
				throw new Error(
					`token endpoint rejected ${secretValue} for ${authCodeValue}`,
				);
			},
		},
		{
			label: "Google sign-in is not configured on the server",
			notified: "GoogleSignInConfigurationError",
			request: googleCallback(`code=${authCodeValue}&state=state-value`),
			exchangeCode: undefined,
		},
	])(
		"notifies the operator when $label",
		async ({ notified, request, exchangeCode }) => {
			const mail = operatorMail();
			const app = makeApp(
				{},
				{
					extra: extraWith(mail),
					googleOAuth:
						exchangeCode === undefined ? undefined : googleOAuth(exchangeCode),
				},
			);
			const response = await app.request(request.path, request.init);
			expect(response.status).toBe(302);
			expect(response.headers.get("location")).toBe("/login?error=google");
			expect(mail.sent).toHaveLength(1);
			expect(mail.sent[0].text).toContain(notified);
			expect(mail.sent[0].text).not.toContain(secretValue);
			expect(mail.sent[0].text).not.toContain(authCodeValue);
		},
	);

	it.each([
		{
			label: "the user cancels at Google",
			request: googleCallback("error=access_denied&state=state-value"),
			exchangeCode: async () => ({
				email: "x@example.com",
				emailVerified: true,
			}),
		},
		{
			label: "the verified address has no active account",
			request: googleCallback(`code=${authCodeValue}&state=state-value`),
			exchangeCode: async () => ({
				email: "nobody@example.com",
				emailVerified: true,
			}),
		},
	])(
		"does not notify the operator when $label",
		async ({ request, exchangeCode }) => {
			const mail = operatorMail();
			const app = makeApp(
				{},
				{ extra: extraWith(mail), googleOAuth: googleOAuth(exchangeCode) },
			);
			const response = await app.request(request.path, request.init);
			expect(response.status).toBe(302);
			expect(response.headers.get("location")).toBe("/login?error=google");
			expect(mail.sent).toHaveLength(0);
		},
	);

	it("notifies the operator when the identity provider cannot be reached at sign-in start", async () => {
		const mail = operatorMail();
		const identityProviders = new InMemoryTenantIdentityProviderRepository();
		await TenantIdentityProviderSave(
			{
				identityProviders,
				secretCipher: new ReversibleFakeSecretCipher(),
				clock: new FixedClock("2026-12-25T00:00:00.000Z"),
			},
			{
				tenantId: tenant.id,
				protocol: "openIdConnect",
				enabled: true,
				issuer: "https://idp.example.com",
				clientId: "facilitator-client",
				clientSecret: secretValue,
			},
		);
		const app = makeApp({}, { extra: extraWith(mail, identityProviders) });
		const response = await app.request(`/api/sso/${tenant.slug}/start`);
		expect(response.status).toBe(302);
		expect(response.headers.get("location")).toContain(
			"/login?error=sso&reason=identityProviderUnavailable",
		);
		expect(mail.sent).toHaveLength(1);
		expect(mail.sent[0].text).toContain("OpenIdConnectSignOnProviderFailure");
		expect(mail.sent[0].text).not.toContain(secretValue);
	});

	it("notifies the operator when the SAML response is rejected", async () => {
		const mail = operatorMail();
		const identityProviders = new InMemoryTenantIdentityProviderRepository();
		await TenantIdentityProviderSave(
			{
				identityProviders,
				secretCipher: new ReversibleFakeSecretCipher(),
				clock: new FixedClock("2026-12-25T00:00:00.000Z"),
			},
			{
				tenantId: tenant.id,
				protocol: "saml",
				enabled: true,
				entityId: "https://saml.example.com/idp",
				ssoUrl: "https://saml.example.com/sso",
				certificatePem:
					"-----BEGIN CERTIFICATE-----\nMII\n-----END CERTIFICATE-----",
			},
		);
		const app = makeApp({}, { extra: extraWith(mail, identityProviders) });
		const start = await app.request(`/api/sso/${tenant.slug}/start`);
		const relayState =
			new URL(start.headers.get("location") ?? "").searchParams.get(
				"RelayState",
			) ?? "";
		const response = await app.request("/api/sso/saml/acs", {
			method: "POST",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				SAMLResponse: "tampered-response",
				RelayState: relayState,
			}).toString(),
		});
		expect(response.status).toBe(302);
		expect(response.headers.get("location")).toContain(
			"/login?error=sso&reason=samlResponseRejected",
		);
		expect(mail.sent).toHaveLength(1);
		expect(mail.sent[0].text).toContain("SamlSignOnResponseRejected");
	});

	it.each([
		{
			label: "the token exchange with the identity provider fails",
			tokenStatus: 500,
			tokenBody: "server error",
			notified: "OpenIdConnectSignOnProviderFailure",
			reason: "identityProviderUnavailable",
		},
		{
			label: "the identity provider returns an ID token that is rejected",
			tokenStatus: 200,
			tokenBody: JSON.stringify({
				id_token: "not-a-jwt",
				token_type: "Bearer",
			}),
			notified: "OpenIdConnectSignOnTokenRejected",
			reason: "idTokenRejected",
		},
	])(
		"notifies the operator when $label during the callback",
		async ({ tokenStatus, tokenBody, notified, reason }) => {
			const mail = operatorMail();
			const identityProviders = new InMemoryTenantIdentityProviderRepository();
			await TenantIdentityProviderSave(
				{
					identityProviders,
					secretCipher: new ReversibleFakeSecretCipher(),
					clock: new FixedClock("2026-12-25T00:00:00.000Z"),
				},
				{
					tenantId: tenant.id,
					protocol: "openIdConnect",
					enabled: true,
					issuer: "https://idp.example.com",
					clientId: "facilitator-client",
					clientSecret: secretValue,
				},
			);
			const fetcher = async (url: string) => {
				if (url === "https://idp.example.com/.well-known/openid-configuration")
					return new Response(
						JSON.stringify({
							issuer: "https://idp.example.com",
							authorization_endpoint: "https://idp.example.com/authorize",
							token_endpoint: "https://idp.example.com/token",
							jwks_uri: "https://idp.example.com/jwks",
						}),
						{ headers: { "content-type": "application/json" } },
					);
				if (url === "https://idp.example.com/token")
					return new Response(tokenBody, {
						status: tokenStatus,
						headers: { "content-type": "application/json" },
					});
				if (url === "https://idp.example.com/jwks")
					return new Response(JSON.stringify({ keys: [] }), {
						headers: { "content-type": "application/json" },
					});
				return new Response("not found", { status: 404 });
			};
			const base = extraWith(mail, identityProviders) as never as {
				identity: Record<string, unknown>;
			};
			const app = makeApp(
				{},
				{
					extra: {
						...base,
						identity: {
							...base.identity,
							oidcGateway: createOpenIdConnectGateway(fetcher),
						},
					} as never as FacilitatorExtraDeps,
				},
			);
			const start = await app.request(`/api/sso/${tenant.slug}/start`);
			const state =
				new URL(start.headers.get("location") ?? "").searchParams.get(
					"state",
				) ?? "";
			const response = await app.request(
				`/api/sso/oidc/callback?code=${authCodeValue}&state=${state}`,
			);
			expect(response.status).toBe(302);
			expect(response.headers.get("location")).toContain(
				`/login?error=sso&reason=${reason}`,
			);
			expect(mail.sent).toHaveLength(1);
			expect(mail.sent[0].text).toContain(notified);
			expect(mail.sent[0].text).not.toContain(secretValue);
			expect(mail.sent[0].text).not.toContain(authCodeValue);
		},
	);
});
