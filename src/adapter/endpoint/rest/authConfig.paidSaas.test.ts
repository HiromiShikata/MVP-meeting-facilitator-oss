import { describe, expect, it } from "vitest";
import { InMemoryTenantContractRepository } from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import type { FacilitatorExtraDeps } from "./featureDeps";
import { json, makeApp, request, inMemoryAuditDeps } from "./testApp";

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

describe("auth config reports paidSignUpEnabled only while paid sign-up is enabled", () => {
	it.each([
		[false, false],
		[true, true],
	])(
		"paidSignUpEnabled is %s when enabled is %s",
		async (expected, enabled) => {
			const response = await request(
				makeApp({}, { extra: extraWithPaidSignUp(enabled) }),
				"/api/auth/config",
			);
			expect((await json(response)).paidSignUpEnabled).toBe(
				expected ? true : undefined,
			);
		},
	);
});
