import { describe, expect, it } from "vitest";
import { InMemoryTenantContractRepository } from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import type { FacilitatorExtraDeps } from "./featureDeps";
import { inMemoryAuditDeps, json, makeApp, request } from "./testApp";

const extraWithPaidSignUp = (enabled: boolean): FacilitatorExtraDeps =>
	({
		identity: {},
		accountSecurity: {},
		audit: inMemoryAuditDeps(),
		operatorErrors: {},
		paidSignUp: enabled ? { signUp: {}, billing: {} } : null,
		contracts: new InMemoryTenantContractRepository([]),
		usages: {},
		plans: [],
	}) as never;

const paidSaasOnlyRoutes = [
	["GET", "/api/tenant/audit-logs"],
	["GET", "/api/tenant/data-exports"],
	["POST", "/api/tenant/data-exports"],
	["GET", "/api/tenant/data-exports/export-1/download"],
	["POST", "/api/password-reset"],
	["POST", "/api/password-reset/confirm"],
	["GET", "/api/me/two-factor"],
	["POST", "/api/me/two-factor/setup"],
	["POST", "/api/me/two-factor/enable"],
	["POST", "/api/me/two-factor/disable"],
	["GET", "/api/tenant/identity-provider"],
	["PUT", "/api/tenant/identity-provider"],
	["DELETE", "/api/tenant/identity-provider"],
	["GET", "/api/sso/kakuu/start"],
	["POST", "/api/sso/saml/acs"],
	["GET", "/api/sso/oidc/callback"],
	["POST", "/api/sign-up/email"],
	["POST", "/api/sign-up/email/verify"],
	["POST", "/api/sign-up/tenant"],
	["GET", "/api/terms/current"],
	["POST", "/api/terms/agreements"],
	["GET", "/api/plan"],
	["GET", "/api/billing"],
	["POST", "/api/billing/checkout"],
	["POST", "/api/billing/cancel"],
	["POST", "/api/billing/cancel/withdraw"],
	["POST", "/api/billing/portal"],
	["POST", "/api/stripe/webhook"],
] as const;

const routesServedWithEitherFlag = [["POST", "/api/login/two-factor"]] as const;

describe("two-factor verification while the flag is off", () => {
	it("is mounted and reports a missing encryption key explicitly", async () => {
		const app = makeApp({}, { extra: extraWithPaidSignUp(false) });
		const response = await request(app, "/api/login/two-factor", {
			method: "POST",
		});
		expect(response.status).toBe(503);
		expect(await json(response)).toEqual({
			error: { code: "twoFactorKeyMissing" },
		});
	});
});

describe("paid SaaS API routes are absent while the flag is off", () => {
	it.each(paidSaasOnlyRoutes)(
		"%s %s answers exactly like an unknown path",
		async (method, path) => {
			const app = makeApp({}, { extra: extraWithPaidSignUp(false) });
			const unknown = await request(app, "/api/no-such-route", { method });
			const response = await request(app, path, { method });
			expect(response.status).toBe(unknown.status);
			expect(response.status).toBe(404);
		},
	);
});

describe("paid SaaS API routes are mounted while the flag is on", () => {
	it.each([...paidSaasOnlyRoutes, ...routesServedWithEitherFlag])(
		"%s %s is mounted",
		async (method, path) => {
			const app = makeApp({}, { extra: extraWithPaidSignUp(true) });
			const response = await request(app, path, { method });
			expect(response.status).not.toBe(404);
		},
	);
});

describe("auth config keeps the base response while the flag is off", () => {
	it("omits paidSignUpEnabled", async () => {
		const response = await request(
			makeApp({}, { extra: extraWithPaidSignUp(false) }),
			"/api/auth/config",
		);
		expect(await json(response)).toEqual({ googleLogin: false });
	});

	it("reports paidSignUpEnabled true while the flag is on", async () => {
		const response = await request(
			makeApp({}, { extra: extraWithPaidSignUp(true) }),
			"/api/auth/config",
		);
		expect(await json(response)).toEqual({
			googleLogin: false,
			paidSignUpEnabled: true,
		});
	});
});
