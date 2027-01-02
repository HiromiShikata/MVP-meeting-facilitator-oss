import { describe, expect, it } from "vitest";
import {
	InMemoryTenantIdentityProviderRepository,
	ReversibleFakeSecretCipher,
} from "../../../domain/usecase/testing/inMemoryIdentityRepositories";
import { FixedClock } from "../../../domain/usecase/testing/inMemoryRepositories";
import { createIdentityProviderRoutes } from "./identityProviderRoutes";

const now = "2026-12-28T00:00:00.000Z";
const certificatePem =
	"-----BEGIN CERTIFICATE-----\nMIIBplaceholder\n-----END CERTIFICATE-----";

const setup = () => {
	const identityProviders = new InMemoryTenantIdentityProviderRepository();
	const app = createIdentityProviderRoutes({
		identityProviders,
		secretCipher: new ReversibleFakeSecretCipher(),
		clock: new FixedClock(now),
		requirePermission: async (context, permission) => {
			expect(permission).toBe("manageIdentityProvider");
			const role = context.req.header("x-test-role");
			if (role === "none") return { ok: false, reason: "unauthenticated" };
			if (role === "denied") return { ok: false, reason: "forbidden" };
			return {
				ok: true,
				tenantId: context.req.header("x-test-tenant") ?? "tenant-a",
			};
		},
	});
	return { app, identityProviders };
};

const as = (role: string, tenant = "tenant-a") => ({
	"x-test-role": role,
	"x-test-tenant": tenant,
});

const put = (
	app: ReturnType<typeof setup>["app"],
	body: unknown,
	headers = as("admin"),
) =>
	app.request("/tenant/identity-provider", {
		method: "PUT",
		headers: { ...headers, "content-type": "application/json" },
		body: JSON.stringify(body),
	});

const oidcBody = {
	protocol: "openIdConnect",
	enabled: true,
	issuer: "https://idp.example.com",
	clientId: "facilitator-client",
	clientSecret: "super-secret-value",
};

describe("tenant identity provider routes", () => {
	it("stores an OpenID Connect provider and never returns the client secret", async () => {
		const { app, identityProviders } = setup();
		const response = await put(app, oidcBody);
		expect(response.status).toBe(200);
		const text = await response.text();
		expect(text).not.toContain("super-secret-value");
		expect(text).not.toContain("encryptedClientSecret");
		expect(JSON.parse(text)).toEqual({
			protocol: "openIdConnect",
			enabled: true,
			issuer: "https://idp.example.com",
			clientId: "facilitator-client",
			updatedAtIso: now,
		});
		const stored = await identityProviders.findByTenantId("tenant-a");
		expect(stored?.provider).toMatchObject({ protocol: "openIdConnect" });

		const read = await app.request("/tenant/identity-provider", {
			headers: as("admin"),
		});
		expect(read.status).toBe(200);
		expect(await read.text()).not.toContain("super-secret-value");
	});

	it("stores a SAML provider and returns its settings without any secret", async () => {
		const { app } = setup();
		const response = await put(app, {
			protocol: "saml",
			enabled: true,
			entityId: "https://saml.example.com/idp",
			ssoUrl: "https://saml.example.com/sso",
			certificatePem,
		});
		expect(response.status).toBe(200);
		expect(await response.json()).toMatchObject({
			protocol: "saml",
			entityId: "https://saml.example.com/idp",
			ssoUrl: "https://saml.example.com/sso",
			certificatePem,
		});
	});

	it.each([
		[{ ...oidcBody, issuer: "http://idp.example.com" }, "invalidIssuerUrl"],
		[{ ...oidcBody, issuer: "https://10.0.0.1" }, "invalidIssuerUrl"],
		[{ ...oidcBody, clientId: " " }, "invalidClientId"],
		[{ ...oidcBody, clientSecret: "" }, "invalidClientSecret"],
		[
			{
				protocol: "saml",
				enabled: true,
				entityId: "e",
				ssoUrl: "https://saml.example.com/sso",
				certificatePem: "not a certificate",
			},
			"invalidSamlCertificate",
		],
		[
			{
				protocol: "saml",
				enabled: true,
				entityId: "e",
				ssoUrl: "https://localhost/sso",
				certificatePem,
			},
			"invalidSamlSsoUrl",
		],
		[{ protocol: "ldap", enabled: true }, "invalidProtocol"],
	])("rejects invalid settings %#", async (body, code) => {
		const { app, identityProviders } = setup();
		const response = await put(app, body);
		expect(response.status).toBe(422);
		expect(await response.json()).toEqual({ error: { code } });
		expect(await identityProviders.findByTenantId("tenant-a")).toBeNull();
	});

	it("changes only the tenant of the signed-in administrator", async () => {
		const { app, identityProviders } = setup();
		await put(app, oidcBody, as("admin", "tenant-b"));
		expect(await identityProviders.findByTenantId("tenant-a")).toBeNull();
		expect(await identityProviders.findByTenantId("tenant-b")).not.toBeNull();
		expect(
			(await app.request("/tenant/identity-provider", { headers: as("admin") }))
				.status,
		).toBe(404);
	});

	it("deletes the provider for the tenant", async () => {
		const { app } = setup();
		await put(app, oidcBody);
		const deleted = await app.request("/tenant/identity-provider", {
			method: "DELETE",
			headers: as("admin"),
		});
		expect(deleted.status).toBe(204);
		expect(
			(await app.request("/tenant/identity-provider", { headers: as("admin") }))
				.status,
		).toBe(404);
	});

	it("answers 401 without a signed-in user and 403 without the permission", async () => {
		const { app, identityProviders } = setup();
		const unauthenticated = await put(app, oidcBody, as("none"));
		expect(unauthenticated.status).toBe(401);
		const forbidden = await put(app, oidcBody, as("denied"));
		expect(forbidden.status).toBe(403);
		expect(await identityProviders.findByTenantId("tenant-a")).toBeNull();
		expect(
			(
				await app.request("/tenant/identity-provider", {
					headers: as("denied"),
				})
			).status,
		).toBe(403);
		expect(
			(
				await app.request("/tenant/identity-provider", {
					method: "DELETE",
					headers: as("none"),
				})
			).status,
		).toBe(401);
	});
});
