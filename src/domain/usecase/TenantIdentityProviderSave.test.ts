import { describe, expect, it } from "vitest";
import { TenantIdentityProviderSave } from "./TenantIdentityProviderSave";
import { TenantIdentityProviderFind } from "./TenantIdentityProviderFind";
import { identityProviderSecretAssociatedData } from "../entity/TenantIdentityProvider";
import {
	InMemoryTenantIdentityProviderRepository,
	ReversibleFakeSecretCipher,
} from "./testing/inMemoryIdentityRepositories";
import { FixedClock } from "./testing/inMemoryRepositories";

const validInput = {
	tenantId: "tenant-a",
	protocol: "openIdConnect" as const,
	enabled: true,
	issuer: "https://idp.example.com",
	clientId: "facilitator-client",
	clientSecret: "client-secret-value",
};

const setup = () => {
	const identityProviders = new InMemoryTenantIdentityProviderRepository();
	const deps = {
		identityProviders,
		secretCipher: new ReversibleFakeSecretCipher(),
		clock: new FixedClock("2026-12-28T00:00:00.000Z"),
	};
	return { identityProviders, deps };
};

describe("TenantIdentityProviderSave", () => {
	it.each([
		{
			name: "a non-https issuer",
			patch: { issuer: "http://idp.example.com" },
			reason: "invalidIssuerUrl",
		},
		{
			name: "a private issuer address",
			patch: { issuer: "https://10.0.0.1" },
			reason: "invalidIssuerUrl",
		},
		{
			name: "an issuer with credentials",
			patch: { issuer: "https://u:p@idp.example.com" },
			reason: "invalidIssuerUrl",
		},
		{
			name: "an empty client ID",
			patch: { clientId: "   " },
			reason: "invalidClientId",
		},
		{
			name: "an empty client secret",
			patch: { clientSecret: "" },
			reason: "invalidClientSecret",
		},
	])("refuses $name without storing anything", async (row) => {
		const { identityProviders, deps } = setup();
		await expect(
			TenantIdentityProviderSave(deps, { ...validInput, ...row.patch }),
		).resolves.toEqual({ ok: false, reason: row.reason });
		await expect(
			identityProviders.findByTenantId("tenant-a"),
		).resolves.toBeNull();
	});

	it("stores the client secret encrypted and returns a view without it", async () => {
		const { identityProviders, deps } = setup();
		const result = await TenantIdentityProviderSave(deps, validInput);
		expect(result).toEqual({
			ok: true,
			identityProvider: {
				protocol: "openIdConnect",
				enabled: true,
				issuer: "https://idp.example.com",
				clientId: "facilitator-client",
				updatedAtIso: "2026-12-28T00:00:00.000Z",
			},
		});
		expect(JSON.stringify(result)).not.toContain("client-secret-value");
		const stored = await identityProviders.findByTenantId("tenant-a");
		expect(stored?.provider.encryptedClientSecret).not.toContain(
			"client-secret-value",
		);
	});

	it("reads the saved configuration back without the secret", async () => {
		const { deps, identityProviders } = setup();
		await TenantIdentityProviderSave(deps, validInput);
		const view = await TenantIdentityProviderFind(
			{ identityProviders },
			{ tenantId: "tenant-a" },
		);
		expect(view).not.toBeNull();
		expect(JSON.stringify(view)).not.toContain("encrypted");
		expect(view).not.toHaveProperty("clientSecret");
	});

	it("returns null for a tenant with no saved configuration", async () => {
		const { identityProviders } = setup();
		await expect(
			TenantIdentityProviderFind(
				{ identityProviders },
				{ tenantId: "tenant-b" },
			),
		).resolves.toBeNull();
	});

	describe("with an empty client secret on a stored provider", () => {
		it.each([
			{
				name: "the provider is switched off",
				initialEnabled: true,
				enabled: false,
			},
			{
				name: "the provider is switched on",
				initialEnabled: false,
				enabled: true,
			},
			{
				name: "the enabled flag stays the same",
				initialEnabled: true,
				enabled: true,
			},
		])(
			"keeps the stored encrypted secret when $name",
			async (row) => {
				const { identityProviders, deps } = setup();
				await TenantIdentityProviderSave(deps, {
					...validInput,
					enabled: row.initialEnabled,
				});
				const before = await identityProviders.findByTenantId("tenant-a");
				const result = await TenantIdentityProviderSave(deps, {
					...validInput,
					enabled: row.enabled,
					clientSecret: "",
				});
				expect(result).toEqual({
					ok: true,
					identityProvider: {
						protocol: "openIdConnect",
						enabled: row.enabled,
						issuer: "https://idp.example.com",
						clientId: "facilitator-client",
						updatedAtIso: "2026-12-28T00:00:00.000Z",
					},
				});
				const stored = await identityProviders.findByTenantId("tenant-a");
				expect(stored?.enabled).toBe(row.enabled);
				expect(stored?.provider).toEqual(before?.provider);
				expect(stored?.provider.protocol).toBe("openIdConnect");
				if (stored?.provider.protocol !== "openIdConnect") return;
				await expect(
					deps.secretCipher.decrypt(
						stored.provider.encryptedClientSecret,
						identityProviderSecretAssociatedData(
							"tenant-a",
							"https://idp.example.com",
							"facilitator-client",
						),
					),
				).resolves.toBe("client-secret-value");
			},
		);

		it.each([
			{
				name: "the issuer changed",
				patch: { issuer: "https://other-idp.example.com" },
			},
			{
				name: "the client ID changed",
				patch: { clientId: "other-client" },
			},
		])(
			"refuses an empty client secret when $name, and stores nothing",
			async (row) => {
				const { identityProviders, deps } = setup();
				await TenantIdentityProviderSave(deps, validInput);
				const before = await identityProviders.findByTenantId("tenant-a");
				await expect(
					TenantIdentityProviderSave(deps, {
						...validInput,
						...row.patch,
						clientSecret: "",
					}),
				).resolves.toEqual({ ok: false, reason: "invalidClientSecret" });
				await expect(
					identityProviders.findByTenantId("tenant-a"),
				).resolves.toEqual(before);
			},
		);
	});
});
