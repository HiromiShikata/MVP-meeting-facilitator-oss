import { describe, expect, it } from "vitest";
import { InMemoryTenantContractRepository } from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import type { FacilitatorExtraDeps } from "./featureDeps";
import { inMemoryAuditDeps, login, makeApp, request } from "./testApp";

// Paid sign-up disabled: the extra dependency for paidSignUp is null, and
// the tenant has no contract row. Such a tenant is the base product's user.
const extraWithPaidSignUpOff = (): FacilitatorExtraDeps =>
	({
		identity: {},
		accountSecurity: {},
		audit: inMemoryAuditDeps(),
		operatorErrors: {},
		paidSignUp: null,
		contracts: new InMemoryTenantContractRepository([]),
		usages: {},
		plans: [],
	}) as never;

describe("stopped-tenant guard leaves the base product unchanged while paid sign-up is off", () => {
	it.each([
		{ label: "users list", path: "/api/users" },
		{ label: "own profile", path: "/api/me" },
	])(
		"a tenant with no contract row keeps the $label answer 200",
		async ({ path }) => {
			const app = makeApp({}, { extra: extraWithPaidSignUpOff() });
			const { cookie } = await login(app);
			const response = await request(app, path, { headers: { cookie } });
			expect(response.status).toBe(200);
		},
	);
});
