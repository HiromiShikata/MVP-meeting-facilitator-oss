import { describe, expect, it } from "vitest";
import { OpenIdConnectSignOnComplete } from "./OpenIdConnectSignOnComplete";
import { OpenIdConnectSignOnStart } from "./OpenIdConnectSignOnStart";
import { TenantIdentityProviderSave } from "./TenantIdentityProviderSave";
import type { User } from "../entity/User";
import type { Tenant } from "../entity/Tenant";
import type { OpenIdConnectIdTokenVerification } from "./adapter-interface/identityPorts";
import {
	InMemoryIdentitySessionRepository,
	InMemoryTenantIdentityProviderRepository,
	InMemoryTenantSignOnRequestRepository,
	ReversibleFakeSecretCipher,
} from "./testing/inMemoryIdentityRepositories";
import {
	InMemoryTenantRepository,
	InMemoryUserRepository,
} from "./testing/inMemoryRepositories";

const issuer = "https://idp.example.com";
const tenantA: Tenant = {
	id: "tenant-a",
	slug: "a",
	companyName: "A社",
	status: "active",
	mailDomain: null,
	retentionDays: null,
} as Tenant;
const tenantB: Tenant = {
	id: "tenant-b",
	slug: "b",
	companyName: "B社",
	status: "active",
	mailDomain: null,
	retentionDays: null,
} as Tenant;
const userInA = (overrides: Partial<User> = {}): User => ({
	id: "user-a",
	tenantId: "tenant-a",
	name: "A",
	email: "member@example.com",
	organizationId: null,
	status: "active",
	passwordHash: null,
	...overrides,
});

const okClaims = (
	overrides: Partial<{
		email: string | null;
		emailVerified: boolean;
		nonce: string | null;
	}> = {},
): OpenIdConnectIdTokenVerification => ({
	ok: true,
	claims: {
		subject: "subject-1",
		email: "member@example.com",
		emailVerified: true,
		nonce: "nonce-1",
		...overrides,
	},
});

const setup = async (
	options: {
		users?: User[];
		tenants?: Tenant[];
		verification?: OpenIdConnectIdTokenVerification;
	} = {},
) => {
	const identityProviders = new InMemoryTenantIdentityProviderRepository();
	const signOnRequests = new InMemoryTenantSignOnRequestRepository();
	const sessions = new InMemoryIdentitySessionRepository();
	const users = new InMemoryUserRepository(options.users ?? [userInA()]);
	const tenants = new InMemoryTenantRepository(
		options.tenants ?? [tenantA, tenantB],
	);
	const secretCipher = new ReversibleFakeSecretCipher();
	const clock = {
		now: "2026-12-28T00:00:00.000Z",
		nowIso() {
			return this.now;
		},
	};
	await TenantIdentityProviderSave(
		{ identityProviders, secretCipher, clock },
		{
			tenantId: "tenant-a",
			protocol: "openIdConnect",
			enabled: true,
			issuer,
			clientId: "facilitator-client",
			clientSecret: "client-secret-value",
		},
	);
	const tokens = ["state-1", "nonce-1", "verifier-1", "session-token"];
	let tokenIndex = 0;
	const randomToken = () => tokens[tokenIndex++] ?? "unexpected";
	const hashToken = async (value: string) => `h:${value}`;
	const gateway = {
		discover: async () => ({
			authorizationEndpoint: "https://idp.example.com/authorize",
			tokenEndpoint: "https://idp.example.com/token",
			jwksUri: "https://idp.example.com/jwks",
		}),
		exchangeCode: async () => ({ idToken: "header.payload.signature" }),
		verifyIdToken: async () => options.verification ?? okClaims(),
	};
	const startDeps = {
		identityProviders,
		signOnRequests,
		secretCipher,
		clock,
		gateway,
		randomToken,
		hashToken,
		pkceChallenge: async (verifier: string) => `challenge-of-${verifier}`,
		redirectUri: "https://facilitator.example.com/sso/oidc/callback",
	};
	const started = await OpenIdConnectSignOnStart(startDeps, {
		tenantId: "tenant-a",
	});
	if (!started.ok) throw new Error("start failed");
	const completeDeps = {
		identityProviders,
		signOnRequests,
		tenants,
		users,
		sessions,
		secretCipher,
		gateway,
		clock,
		newSessionToken: () => "session-token",
		hashToken,
		redirectUri: "https://facilitator.example.com/sso/oidc/callback",
	};
	return { completeDeps, identityProviders, sessions, clock, signOnRequests };
};

describe("OpenIdConnectSignOnComplete", () => {
	it("creates a session for the existing member whose verified email matches", async () => {
		const { completeDeps, sessions } = await setup();
		const result = await OpenIdConnectSignOnComplete(completeDeps, {
			state: "state-1",
			code: "code-1",
		});
		expect(result).toEqual({
			ok: true,
			sessionToken: "session-token",
			userId: "user-a",
		});
		await expect(
			sessions.findByTokenHash("h:session-token"),
		).resolves.toMatchObject({
			userId: "user-a",
			tenantId: "tenant-a",
		});
	});

	it.each([
		{
			name: "an unknown state",
			state: "state-unknown",
			options: {},
			reason: "unknownRequest",
		},
		{
			name: "a verifier that rejects the ID token",
			state: "state-1",
			options: {
				verification: { ok: false as const, reason: "badSignature" as const },
			},
			reason: "idTokenRejected",
			idTokenRejection: "badSignature",
		},
		{
			name: "a nonce that differs from the one sent",
			state: "state-1",
			options: { verification: okClaims({ nonce: "nonce-other" }) },
			reason: "nonceMismatch",
		},
		{
			name: "an ID token without a nonce",
			state: "state-1",
			options: { verification: okClaims({ nonce: null }) },
			reason: "nonceMismatch",
		},
		{
			name: "an unverified email",
			state: "state-1",
			options: { verification: okClaims({ emailVerified: false }) },
			reason: "emailNotVerified",
		},
		{
			name: "a member of another tenant only",
			state: "state-1",
			options: { users: [userInA({ id: "user-b", tenantId: "tenant-b" })] },
			reason: "invitationRequired",
		},
		{
			name: "no matching user",
			state: "state-1",
			options: { users: [] },
			reason: "invitationRequired",
		},
		{
			name: "a suspended member",
			state: "state-1",
			options: { users: [userInA({ status: "suspended" })] },
			reason: "userSuspended",
		},
		{
			name: "a stopped tenant",
			state: "state-1",
			options: {
				tenants: [{ ...tenantA, status: "stopped" as const }, tenantB],
			},
			reason: "tenantStopped",
		},
	])("refuses $name", async (row) => {
		const { completeDeps, sessions } = await setup(row.options);
		const result = await OpenIdConnectSignOnComplete(completeDeps, {
			state: row.state,
			code: "code-1",
		});
		expect(result).toMatchObject({ ok: false, reason: row.reason });
		await expect(
			sessions.findByTokenHash("h:session-token"),
		).resolves.toBeNull();
	});

	it("refuses the same state a second time", async () => {
		const { completeDeps } = await setup();
		await OpenIdConnectSignOnComplete(completeDeps, {
			state: "state-1",
			code: "code-1",
		});
		await expect(
			OpenIdConnectSignOnComplete(completeDeps, {
				state: "state-1",
				code: "code-1",
			}),
		).resolves.toEqual({ ok: false, reason: "requestAlreadyUsed" });
	});

	it("refuses a request older than ten minutes", async () => {
		const { completeDeps, clock } = await setup();
		clock.now = "2026-12-28T00:10:00.000Z";
		await expect(
			OpenIdConnectSignOnComplete(completeDeps, {
				state: "state-1",
				code: "code-1",
			}),
		).resolves.toEqual({ ok: false, reason: "requestExpired" });
	});

	it("refuses a request whose provider settings changed after it started", async () => {
		const { completeDeps, identityProviders } = await setup();
		const stored = await identityProviders.findByTenantId("tenant-a");
		if (!stored) throw new Error("provider missing");
		await identityProviders.save({
			...stored,
			provider: { ...stored.provider, issuer: "https://other.example.com" },
		});
		await expect(
			OpenIdConnectSignOnComplete(completeDeps, {
				state: "state-1",
				code: "code-1",
			}),
		).resolves.toEqual({ ok: false, reason: "identityProviderChanged" });
	});

	it("refuses when the provider was disabled after the request started", async () => {
		const { completeDeps, identityProviders } = await setup();
		const stored = await identityProviders.findByTenantId("tenant-a");
		if (!stored) throw new Error("provider missing");
		await identityProviders.save({ ...stored, enabled: false });
		await expect(
			OpenIdConnectSignOnComplete(completeDeps, {
				state: "state-1",
				code: "code-1",
			}),
		).resolves.toEqual({ ok: false, reason: "identityProviderDisabled" });
	});
});
