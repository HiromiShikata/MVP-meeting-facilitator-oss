import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { Plan } from "../../../domain/entity/Plan";
import type { FacilitatorExtraDeps, PaidSignUpDeps } from "./featureDeps";
import { createPlanRoutes } from "./planRoutes";
import { makeApp, request, inMemoryAuditDeps } from "./testApp";

const standardPlan: Plan = {
	id: "standard",
	monthlyAmountExcludingTaxYen: 10000,
	monthlyAmountIncludingTaxYen: 11000,
	includedMeetingMinutes: 600,
	billingPeriod: "monthly",
	stripePriceId: "price_standard",
};

const baseExtra = {
	identity: {},
	accountSecurity: {},
	audit: inMemoryAuditDeps(),
	operatorErrors: {},
	plans: [standardPlan],
};

const paidSignUpWithoutRepositories = {
	signUp: {},
	billing: {},
} as unknown as PaidSignUpDeps;

const fetchPlan = (plans: Plan[]) => {
	const app = new Hono();
	app.route("/api", createPlanRoutes({ plans }));
	return app.request("/api/plan");
};

describe("GET /api/plan behind PAID_SIGN_UP_ENABLED", () => {
	it("answers 404 when the flag is off", async () => {
		const extra = {
			...baseExtra,
			paidSignUp: null,
		} as unknown as FacilitatorExtraDeps;
		const app = makeApp({}, { extra });
		const response = await request(app, "/api/plan");
		expect(response.status).toBe(404);
	});

	it("returns the configured plan on sale without sign-in when the flag is on", async () => {
		const extra = {
			...baseExtra,
			paidSignUp: paidSignUpWithoutRepositories,
		} as unknown as FacilitatorExtraDeps;
		const app = makeApp({}, { extra });
		const response = await request(app, "/api/plan");
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			plan: {
				id: "standard",
				monthlyAmountIncludingTaxYen: 11000,
				monthlyAmountExcludingTaxYen: 10000,
				taxAmountYen: 1000,
				includedMeetingMinutes: 600,
			},
		});
	});
});

describe("createPlanRoutes", () => {
	it("follows a changed configuration", async () => {
		const response = await fetchPlan([
			{
				...standardPlan,
				id: "light",
				monthlyAmountExcludingTaxYen: 5000,
				monthlyAmountIncludingTaxYen: 5500,
				includedMeetingMinutes: 120,
			},
		]);
		expect(await response.json()).toEqual({
			plan: {
				id: "light",
				monthlyAmountIncludingTaxYen: 5500,
				monthlyAmountExcludingTaxYen: 5000,
				taxAmountYen: 500,
				includedMeetingMinutes: 120,
			},
		});
	});
});
