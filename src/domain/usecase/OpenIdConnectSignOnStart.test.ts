import { describe, expect, it } from "vitest";
import { OpenIdConnectSignOnStart } from "./OpenIdConnectSignOnStart";
import { TenantIdentityProviderSave } from "./TenantIdentityProviderSave";
import {
	InMemoryTenantIdentityProviderRepository,
	InMemoryTenantSignOnRequestRepository,
	ReversibleFakeSecretCipher,
} from "./testing/inMemoryIdentityRepositories";
import { FixedClock } from "./testing/inMemoryRepositories";

const issuer = "https://idp.example.com";
const tokens = ["state-1", "nonce-1", "verifier-1"];

const setup = async (enabled = true) => {
	const identityProviders = new InMemoryTenantIdentityProviderRepository();
	const signOnRequests = new InMemoryTenantSignOnRequestRepository();
	const secretCipher = new ReversibleFakeSecretCipher();
	const clock = new FixedClock("2026-12-28T00:00:00.000Z");
	await TenantIdentityProviderSave(
		{ identityProviders, secretCipher, clock },
		{
			tenantId: "tenant-a",
			protocol: "openIdConnect",
			enabled,
			issuer,
			clientId: "facilitator-client",
			clientSecret: "client-secret-value",
		},
	);
	let index = 0;
	const deps = {
		identityProviders,
		signOnRequests,
		secretCipher,
		clock,
		gateway: {
			discover: async (value: string) => {
				expect(value).toBe(issuer);
				return {
					authorizationEndpoint: "https://idp.example.com/authorize",
					tokenEndpoint: "https://idp.example.com/token",
					jwksUri: "https://idp.example.com/jwks",
				};
			},
		},
		randomToken: () => tokens[index++] ?? "unexpected",
		hashToken: async (value: string) => `h:${value}`,
		pkceChallenge: async (verifier: string) => `challenge-of-${verifier}`,
		redirectUri: "https://facilitator.example.com/sso/oidc/callback",
	};
	return { deps, signOnRequests };
};

describe("OpenIdConnectSignOnStart", () => {
	it("refuses a tenant whose identity provider is disabled and stores nothing", async () => {
		const { deps, signOnRequests } = await setup(false);
		await expect(
			OpenIdConnectSignOnStart(deps, { tenantId: "tenant-a" }),
		).resolves.toEqual({ ok: false, reason: "identityProviderDisabled" });
		await expect(
			signOnRequests.findByStateHash("h:state-1"),
		).resolves.toBeNull();
	});

	it("refuses a tenant with no identity provider", async () => {
		const { deps } = await setup();
		await expect(
			OpenIdConnectSignOnStart(deps, { tenantId: "tenant-unknown" }),
		).resolves.toEqual({ ok: false, reason: "identityProviderDisabled" });
	});

	it("builds the authorization request with state, nonce and S256 PKCE", async () => {
		const { deps } = await setup();
		const result = await OpenIdConnectSignOnStart(deps, {
			tenantId: "tenant-a",
		});
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const url = new URL(result.authorizationUrl);
		expect(url.origin + url.pathname).toBe("https://idp.example.com/authorize");
		expect(Object.fromEntries(url.searchParams.entries())).toEqual({
			response_type: "code",
			client_id: "facilitator-client",
			redirect_uri: "https://facilitator.example.com/sso/oidc/callback",
			scope: "openid email profile",
			state: "state-1",
			nonce: "nonce-1",
			code_challenge: "challenge-of-verifier-1",
			code_challenge_method: "S256",
		});
	});

	it("stores only hashes of state and nonce, and a sealed verifier, expiring in ten minutes", async () => {
		const { deps, signOnRequests } = await setup();
		await OpenIdConnectSignOnStart(deps, { tenantId: "tenant-a" });
		const stored = await signOnRequests.findByStateHash("h:state-1");
		expect(stored).toEqual({
			stateHash: "h:state-1",
			tenantId: "tenant-a",
			nonceHash: "h:nonce-1",
			encryptedPkceVerifier: expect.any(String),
			expiresAtIso: "2026-12-28T00:10:00.000Z",
			usedAtIso: null,
		});
		expect(JSON.stringify(stored)).not.toContain('"state-1"');
		await expect(
			new ReversibleFakeSecretCipher().decrypt(
				stored?.encryptedPkceVerifier ?? "",
				JSON.stringify(["tenant-a", issuer, "facilitator-client"]),
			),
		).resolves.toBe("verifier-1");
	});
});
