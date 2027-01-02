import type {
	TenantAuditEntry,
	TenantAuditRecorder,
} from "./tenantAuditRecorder";
import { describe, expect, it } from "vitest";
import type { Tenant } from "../../../domain/entity/Tenant";
import type { User } from "../../../domain/entity/User";
import type { SamlGateway } from "../../../domain/usecase/adapter-interface/SamlGateway";
import { TenantIdentityProviderSave } from "../../../domain/usecase/TenantIdentityProviderSave";
import {
	InMemoryIdentitySessionRepository,
	InMemoryTenantIdentityProviderRepository,
	InMemoryTenantSignOnRequestRepository,
	InMemoryUsedSamlAssertionRepository,
	ReversibleFakeSecretCipher,
} from "../../../domain/usecase/testing/inMemoryIdentityRepositories";
import {
	InMemoryTenantRepository,
	InMemoryUserRepository,
} from "../../../domain/usecase/testing/inMemoryRepositories";
import { createOpenIdConnectGateway } from "../../identity/OpenIdConnectHttp";
import { encodeBase64Url } from "../../identity/encoding";
import { createSsoRoutes, type SsoRouteDeps } from "./ssoRoutes";

const startIso = "2026-12-28T00:00:00.000Z";
const startSeconds = Date.parse(startIso) / 1000;
const issuer = "https://idp.example.com";
const clientId = "facilitator-client";
const samlEntityId = "https://saml.example.com/idp";
const samlSsoUrl = "https://saml.example.com/sso";
const certificatePem =
	"-----BEGIN CERTIFICATE-----\nMIIBplaceholder\n-----END CERTIFICATE-----";
const origin = "http://localhost";
const encoder = new TextEncoder();

const tenantA: Tenant = {
	id: "tenant-a",
	slug: "a",
	companyName: "A社",
	mailDomain: null,
	retentionDays: null,
	status: "active",
};
const tenantB: Tenant = {
	...tenantA,
	id: "tenant-b",
	slug: "b",
	companyName: "B社",
};
const stoppedTenant: Tenant = {
	...tenantA,
	id: "tenant-c",
	slug: "c",
	status: "stopped",
};

const user = (overrides: Partial<User>): User => ({
	id: "user-a",
	tenantId: "tenant-a",
	name: "A",
	email: "member@example.com",
	organizationId: null,
	status: "active",
	passwordHash: null,
	...overrides,
});

class MutableClock {
	now = startIso;
	nowIso() {
		return this.now;
	}
}

const rsaKeyPair: Promise<CryptoKeyPair> = crypto.subtle.generateKey(
	{
		name: "RSASSA-PKCS1-v1_5",
		modulusLength: 2048,
		publicExponent: new Uint8Array([1, 0, 1]),
		hash: "SHA-256",
	},
	true,
	["sign", "verify"],
);
const signingKey = () => rsaKeyPair;

const signJwt = async (payload: Record<string, unknown>) => {
	const pair = await signingKey();
	const header = encodeBase64Url(
		encoder.encode(JSON.stringify({ alg: "RS256", kid: "key-1", typ: "JWT" })),
	);
	const body = encodeBase64Url(encoder.encode(JSON.stringify(payload)));
	const signature = await crypto.subtle.sign(
		{ name: "RSASSA-PKCS1-v1_5" },
		pair.privateKey,
		encoder.encode(`${header}.${body}`),
	);
	return `${header}.${body}.${encodeBase64Url(new Uint8Array(signature))}`;
};

const idPayload = (nonce: string, overrides: Record<string, unknown> = {}) => ({
	iss: issuer,
	aud: clientId,
	sub: "subject-1",
	exp: startSeconds + 300,
	iat: startSeconds,
	nonce,
	email: "member@example.com",
	email_verified: true,
	...overrides,
});

const json = (value: unknown) =>
	new Response(JSON.stringify(value), {
		status: 200,
		headers: { "content-type": "application/json" },
	});

class FakeOidcProvider {
	idToken = "";
	jwk: JsonWebKey | null = null;
	async fetch(url: string): Promise<Response> {
		if (url === `${issuer}/.well-known/openid-configuration`)
			return json({
				issuer,
				authorization_endpoint: `${issuer}/authorize`,
				token_endpoint: `${issuer}/token`,
				jwks_uri: `${issuer}/jwks`,
			});
		if (url === `${issuer}/token`) return json({ id_token: this.idToken });
		if (url === `${issuer}/jwks`) {
			const pair = await signingKey();
			this.jwk ??= {
				...(await crypto.subtle.exportKey("jwk", pair.publicKey)),
				kid: "key-1",
				use: "sig",
			};
			return json({ keys: [this.jwk] });
		}
		return new Response("not found", { status: 404 });
	}
}

type SamlCall = Parameters<SamlGateway["verifyResponse"]>[0];
type SamlVerification = Awaited<ReturnType<SamlGateway["verifyResponse"]>>;

class FakeSamlGateway implements SamlGateway {
	authnCalls: Parameters<SamlGateway["buildAuthnRequestUrl"]>[0][] = [];
	verifyCalls: SamlCall[] = [];
	verification: SamlVerification = {
		ok: true,
		assertionId: "assertion-1",
		email: "member@example.com",
		notOnOrAfterIso: "2026-12-28T00:05:00.000Z",
	};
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
		return `<EntityDescriptor entityID="${input.entityId}"><AssertionConsumerService Location="${input.acsUrl}"/></EntityDescriptor>`;
	}
	async verifyResponse(input: SamlCall) {
		this.verifyCalls.push(input);
		return this.verification;
	}
}

const setup = async (
	options: {
		seed?: "oidc" | "saml" | "none";
		tenantAudit?: TenantAuditRecorder;
	} = {},
) => {
	const clock = new MutableClock();
	const tenants = new InMemoryTenantRepository([
		tenantA,
		tenantB,
		stoppedTenant,
	]);
	const users = new InMemoryUserRepository([
		user({ id: "user-a" }),
		user({
			id: "user-suspended",
			email: "suspended@example.com",
			status: "suspended",
		}),
		user({ id: "user-b", tenantId: "tenant-b", email: "only-b@example.com" }),
		user({ id: "user-c", tenantId: "tenant-c", email: "member@example.com" }),
	]);
	const sessions = new InMemoryIdentitySessionRepository();
	const identityProviders = new InMemoryTenantIdentityProviderRepository();
	const signOnRequests = new InMemoryTenantSignOnRequestRepository();
	const usedAssertions = new InMemoryUsedSamlAssertionRepository();
	const secretCipher = new ReversibleFakeSecretCipher();
	const oidcProvider = new FakeOidcProvider();
	const samlGateway = new FakeSamlGateway();
	let tokenCounter = 0;
	let sessionCounter = 0;
	const deps: SsoRouteDeps = {
		tenantAudit: options.tenantAudit,
		identityProviders,
		signOnRequests,
		usedAssertions,
		tenants,
		users,
		sessions,
		secretCipher,
		oidcGateway: createOpenIdConnectGateway((url) => oidcProvider.fetch(url)),
		samlGateway,
		clock,
		newSessionToken: () => `session-${++sessionCounter}`,
		randomToken: () => `tok-${++tokenCounter}`,
		hashToken: async (value) => `h:${value}`,
		pkceChallenge: async (value) => `challenge:${value}`,
	};
	if (options.seed === "oidc" || options.seed === "saml")
		await TenantIdentityProviderSave(
			{ identityProviders, secretCipher, clock },
			options.seed === "oidc"
				? {
						tenantId: "tenant-a",
						protocol: "openIdConnect",
						enabled: true,
						issuer,
						clientId,
						clientSecret: "client-secret",
					}
				: {
						tenantId: "tenant-a",
						protocol: "saml",
						enabled: true,
						entityId: samlEntityId,
						ssoUrl: samlSsoUrl,
						certificatePem,
					},
		);
	return {
		app: createSsoRoutes(deps),
		clock,
		sessions,
		identityProviders,
		tenants,
		oidcProvider,
		samlGateway,
		signOnRequests,
	};
};

const startOidc = async (app: ReturnType<typeof createSsoRoutes>) => {
	const response = await app.request("/sso/a/start");
	const location = new URL(response.headers.get("location") ?? "/", origin);
	return {
		response,
		state: location.searchParams.get("state") ?? "",
		nonce: location.searchParams.get("nonce") ?? "",
		location,
	};
};

const callbackOidc = (app: ReturnType<typeof createSsoRoutes>, state: string) =>
	app.request(`/sso/oidc/callback?code=code-1&state=${state}`);

const startSaml = async (app: ReturnType<typeof createSsoRoutes>) => {
	const response = await app.request("/sso/a/start");
	const location = new URL(response.headers.get("location") ?? "/", origin);
	return {
		response,
		requestId: location.searchParams.get("RequestId") ?? "",
		relayState: location.searchParams.get("RelayState") ?? "",
		location,
	};
};

const postAcs = (
	app: ReturnType<typeof createSsoRoutes>,
	relayState: string,
	samlResponse = "signed-response",
) =>
	app.request("/sso/saml/acs", {
		method: "POST",
		headers: { "content-type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({
			SAMLResponse: samlResponse,
			RelayState: relayState,
		}).toString(),
	});

const failureReason = (response: Response) =>
	new URL(response.headers.get("location") ?? "/", origin).searchParams.get(
		"reason",
	);

describe("OpenID Connect sign-on routes", () => {
	it("signs a verified member in with a fresh session cookie and sends the request with PKCE and nonce", async () => {
		const { app, oidcProvider, clock } = await setup({ seed: "oidc" });
		const started = await startOidc(app);
		expect(started.response.status).toBe(302);
		expect(started.location.origin + started.location.pathname).toBe(
			`${issuer}/authorize`,
		);
		expect(started.location.searchParams.get("code_challenge_method")).toBe(
			"S256",
		);
		expect(started.location.searchParams.get("scope")).toBe(
			"openid email profile",
		);
		oidcProvider.idToken = await signJwt(idPayload(started.nonce));
		const response = await callbackOidc(app, started.state);
		expect(response.status).toBe(302);
		expect(response.headers.get("location")).toBe(
			`${origin}/a/meetings?q=&status=&organization=`,
		);
		const cookie = response.headers.get("set-cookie") ?? "";
		expect(cookie).toContain("facilitator_session=session-1");
		expect(cookie).toContain("HttpOnly");
		expect(cookie).toContain("SameSite=Lax");
		expect(cookie).toContain("Path=/");
		clock.now = startIso;
	});

	it("records the sign-in of the member the identity provider verified", async () => {
		const entries: TenantAuditEntry[] = [];
		const { app, oidcProvider } = await setup({
			seed: "oidc",
			tenantAudit: async (entry) => {
				entries.push(entry);
			},
		});
		const started = await startOidc(app);
		oidcProvider.idToken = await signJwt(idPayload(started.nonce));
		await callbackOidc(app, started.state);
		expect(entries).toEqual([
			{
				tenantId: tenantA.id,
				userId: "user-a",
				action: "signIn",
				targetType: "user",
				targetId: "user-a",
				clientIp: null,
			},
		]);
	});

	it("leaves no session behind when the sign-in record cannot be written", async () => {
		const { app, oidcProvider, sessions } = await setup({
			seed: "oidc",
			tenantAudit: async () => {
				throw new Error("auditLogWriteFailed");
			},
		});
		const started = await startOidc(app);
		oidcProvider.idToken = await signJwt(idPayload(started.nonce));
		const response = await callbackOidc(app, started.state);
		expect(response.status).toBe(500);
		expect(response.headers.get("set-cookie")).toBeNull();
		expect(await sessions.findByTokenHash("h:session-1")).toBeNull();
	});

	it("rejects an ID token whose claims were changed after signing", async () => {
		const { app, oidcProvider } = await setup({ seed: "oidc" });
		const started = await startOidc(app);
		const token = await signJwt(idPayload(started.nonce));
		const [header, , signature] = token.split(".");
		const forged = encodeBase64Url(
			encoder.encode(
				JSON.stringify(idPayload(started.nonce, { email: "boss@example.com" })),
			),
		);
		oidcProvider.idToken = `${header}.${forged}.${signature}`;
		const response = await callbackOidc(app, started.state);
		expect(failureReason(response)).toBe("idTokenRejected");
	});

	it.each([
		["an expired token", { exp: startSeconds - 3600 }, "idTokenRejected"],
		["another audience", { aud: "other-client" }, "idTokenRejected"],
		["another issuer", { iss: "https://other.example.com" }, "idTokenRejected"],
	])("rejects %s", async (_label, overrides, reason) => {
		const { app, oidcProvider } = await setup({ seed: "oidc" });
		const started = await startOidc(app);
		oidcProvider.idToken = await signJwt(idPayload(started.nonce, overrides));
		expect(failureReason(await callbackOidc(app, started.state))).toBe(reason);
	});

	it("rejects a token whose nonce is not the one sent with the request", async () => {
		const { app, oidcProvider } = await setup({ seed: "oidc" });
		const started = await startOidc(app);
		oidcProvider.idToken = await signJwt(idPayload("forged-nonce"));
		expect(failureReason(await callbackOidc(app, started.state))).toBe(
			"nonceMismatch",
		);
	});

	it("refuses an email the identity provider has not verified", async () => {
		const { app, oidcProvider } = await setup({ seed: "oidc" });
		const started = await startOidc(app);
		oidcProvider.idToken = await signJwt(
			idPayload(started.nonce, { email_verified: false }),
		);
		expect(failureReason(await callbackOidc(app, started.state))).toBe(
			"emailNotVerified",
		);
	});

	it("refuses a replayed callback and a request older than ten minutes", async () => {
		const { app, oidcProvider, clock } = await setup({ seed: "oidc" });
		const started = await startOidc(app);
		oidcProvider.idToken = await signJwt(idPayload(started.nonce));
		expect((await callbackOidc(app, started.state)).status).toBe(302);
		expect(failureReason(await callbackOidc(app, started.state))).toBe(
			"requestAlreadyUsed",
		);

		const late = await startOidc(app);
		oidcProvider.idToken = await signJwt(idPayload(late.nonce));
		clock.now = "2026-12-28T00:10:00.000Z";
		expect(failureReason(await callbackOidc(app, late.state))).toBe(
			"requestExpired",
		);
		clock.now = startIso;
	});

	it("does not sign in an address that belongs only to another tenant", async () => {
		const { app, oidcProvider, sessions } = await setup({ seed: "oidc" });
		const started = await startOidc(app);
		oidcProvider.idToken = await signJwt(
			idPayload(started.nonce, { email: "only-b@example.com" }),
		);
		expect(failureReason(await callbackOidc(app, started.state))).toBe(
			"invitationRequired",
		);
		expect(await sessions.findByTokenHash("h:session-1")).toBeNull();
	});

	it("refuses a suspended member and any member of a stopped tenant", async () => {
		const suspended = await setup({ seed: "oidc" });
		const startedSuspended = await startOidc(suspended.app);
		suspended.oidcProvider.idToken = await signJwt(
			idPayload(startedSuspended.nonce, { email: "suspended@example.com" }),
		);
		expect(
			failureReason(await callbackOidc(suspended.app, startedSuspended.state)),
		).toBe("userSuspended");

		const stopped = await setup({ seed: "oidc" });
		await stopped.tenants.save({ ...tenantA, status: "stopped" });
		const startedStopped = await startOidc(stopped.app);
		stopped.oidcProvider.idToken = await signJwt(
			idPayload(startedStopped.nonce),
		);
		expect(
			failureReason(await callbackOidc(stopped.app, startedStopped.state)),
		).toBe("tenantStopped");
	});

	it("does not start sign-on when the identity provider is disabled", async () => {
		const { app } = await setup({ seed: "none" });
		const response = await app.request("/sso/a/start");
		expect(failureReason(response)).toBe("identityProviderDisabled");
	});
});

describe("SAML sign-on routes", () => {
	it("starts with a request ID that the response must echo, then signs the member in", async () => {
		const { app, samlGateway } = await setup({ seed: "saml" });
		const started = await startSaml(app);
		expect(started.location.origin + started.location.pathname).toBe(
			samlSsoUrl,
		);
		expect(samlGateway.authnCalls[0]).toMatchObject({
			issuer: `${origin}/api/sso/a/saml/metadata`,
			acsUrl: `${origin}/api/sso/saml/acs`,
		});
		const response = await postAcs(app, started.relayState);
		expect(response.status).toBe(302);
		expect(response.headers.get("location")).toBe(
			`${origin}/a/meetings?q=&status=&organization=`,
		);
		expect(response.headers.get("set-cookie")).toContain(
			"facilitator_session=session-1",
		);
		expect(samlGateway.verifyCalls[0]).toMatchObject({
			identityProviderEntityId: samlEntityId,
			certificatePem,
			audience: `${origin}/api/sso/a/saml/metadata`,
			acsUrl: `${origin}/api/sso/saml/acs`,
			expectedRequestId: started.requestId,
		});
	});

	it.each([
		"documentInvalid",
		"signatureInvalid",
		"issuerMismatch",
		"audienceMismatch",
		"recipientMismatch",
		"requestMismatch",
		"expired",
	] as const)(
		"rejects a response with reason %s and creates no session",
		async (reason) => {
			const { app, samlGateway, sessions } = await setup({ seed: "saml" });
			samlGateway.verification = { ok: false, reason };
			const started = await startSaml(app);
			const response = await postAcs(app, started.relayState);
			expect(failureReason(response)).toBe("samlResponseRejected");
			expect(response.headers.get("set-cookie")).toBeNull();
			expect(await sessions.findByTokenHash("h:session-1")).toBeNull();
		},
	);

	it("refuses an assertion ID that was already accepted", async () => {
		const { app } = await setup({ seed: "saml" });
		const first = await startSaml(app);
		expect((await postAcs(app, first.relayState)).status).toBe(302);
		const second = await startSaml(app);
		expect(failureReason(await postAcs(app, second.relayState))).toBe(
			"assertionReplayed",
		);
	});

	it("refuses to reuse a RelayState and an unknown RelayState", async () => {
		const { app } = await setup({ seed: "saml" });
		const started = await startSaml(app);
		expect((await postAcs(app, started.relayState)).status).toBe(302);
		expect(failureReason(await postAcs(app, started.relayState))).toBe(
			"requestAlreadyUsed",
		);
		expect(failureReason(await postAcs(app, "unknown-state"))).toBe(
			"unknownRequest",
		);
	});

	it("keeps SAML and OpenID Connect requests apart", async () => {
		const { app } = await setup({ seed: "saml" });
		const started = await startSaml(app);
		expect(failureReason(await callbackOidc(app, started.relayState))).toBe(
			"unknownRequest",
		);
	});

	it("does not sign in a SAML member who exists only in another tenant", async () => {
		const { app, samlGateway, sessions } = await setup({ seed: "saml" });
		samlGateway.verification = {
			ok: true,
			assertionId: "assertion-b",
			email: "only-b@example.com",
			notOnOrAfterIso: "2026-12-28T00:05:00.000Z",
		};
		const started = await startSaml(app);
		expect(failureReason(await postAcs(app, started.relayState))).toBe(
			"invitationRequired",
		);
		expect(await sessions.findByTokenHash("h:session-1")).toBeNull();
	});

	it("rejects a form without the SAMLResponse or RelayState fields", async () => {
		const { app } = await setup({ seed: "saml" });
		const response = await app.request("/sso/saml/acs", {
			method: "POST",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			body: "RelayState=only",
		});
		expect(failureReason(response)).toBe("invalidResponse");
	});

	it("publishes the service provider metadata for a SAML tenant only", async () => {
		const { app } = await setup({ seed: "saml" });
		const metadata = await app.request("/sso/a/saml/metadata");
		expect(metadata.status).toBe(200);
		expect(metadata.headers.get("content-type")).toContain("application/xml");
		expect(await metadata.text()).toContain(
			`entityID="${origin}/api/sso/a/saml/metadata"`,
		);
		const notSaml = await setup({ seed: "oidc" });
		expect((await notSaml.app.request("/sso/a/saml/metadata")).status).toBe(
			404,
		);
	});
});
