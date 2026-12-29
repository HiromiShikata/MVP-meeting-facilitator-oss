import { describe, expect, it } from "vitest";
import {
	InMemoryTenantContractRepository,
	InMemoryTenantUsageRepository,
} from "../../../domain/usecase/testing/tenantContractInMemoryRepositories";
import type { FacilitatorExtraDeps, PaidSignUpDeps } from "./featureDeps";
import { makeApp, request, inMemoryAuditDeps } from "./testApp";

const baseExtra = {
	identity: {},
	accountSecurity: {},
	audit: inMemoryAuditDeps(),
	operatorErrors: {},
	contracts: new InMemoryTenantContractRepository(),
	usages: new InMemoryTenantUsageRepository(),
	plans: [],
};

const paidSignUpWithoutRepositories = {
	signUp: {},
	billing: {},
} as unknown as PaidSignUpDeps;

const paidRoutes = [
	{ method: "POST", path: "/api/sign-up/email", body: "{}" },
	{ method: "GET", path: "/api/terms/current", body: undefined },
	{ method: "POST", path: "/api/billing/checkout", body: "{}" },
	{ method: "POST", path: "/api/stripe/webhook", body: "{}" },
];

describe("paid sign-up routes behind PAID_SIGN_UP_ENABLED", () => {
	it.each(paidRoutes)(
		"answers $method $path with 404 when the flag is off",
		async ({ method, path, body }) => {
			const extra = { ...baseExtra, paidSignUp: null } as FacilitatorExtraDeps;
			const app = makeApp({}, { extra });
			const response = await request(app, path, {
				method,
				headers: { "content-type": "application/json" },
				body,
			});
			expect(response.status).toBe(404);
		},
	);

	it.each(paidRoutes)(
		"mounts $method $path when the flag is on",
		async ({ method, path, body }) => {
			const extra = {
				...baseExtra,
				paidSignUp: paidSignUpWithoutRepositories,
			} as unknown as FacilitatorExtraDeps;
			const app = makeApp({}, { extra });
			const response = await request(app, path, {
				method,
				headers: { "content-type": "application/json" },
				body,
			});
			expect(response.status).not.toBe(404);
		},
	);
});
