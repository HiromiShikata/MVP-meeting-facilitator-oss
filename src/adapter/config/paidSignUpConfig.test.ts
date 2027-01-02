import { describe, expect, it } from "vitest";
import { readPaidPlans, readPaidSignUpConfig } from "./paidSignUpConfig";

const completeEnvironment = {
	PAID_SIGN_UP_ENABLED: "true",
	APP_BASE_URL: "https://facilitator.example.test",
	STRIPE_SECRET_KEY: "sk_test_value",
	STRIPE_WEBHOOK_SECRET: "whsec_test_value",
	PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN: "10000",
	PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN: "11000",
	PAID_PLAN_INCLUDED_MEETING_MINUTES: "600",
	PAID_PLAN_STRIPE_PRICE_ID: "price_standard",
	PAID_PLAN_STRIPE_TAX_RATE_ID: "txr_standard",
};

const standardPlan = {
	id: "standard",
	monthlyAmountExcludingTaxYen: 10000,
	monthlyAmountIncludingTaxYen: 11000,
	includedMeetingMinutes: 600,
	billingPeriod: "monthly",
	stripePriceId: "price_standard",
	stripeTaxRateId: "txr_standard",
};

describe("readPaidSignUpConfig", () => {
	it.each([
		{
			label: "is off when the flag is unset",
			environment: { ...completeEnvironment, PAID_SIGN_UP_ENABLED: undefined },
			result: null,
		},
		{
			label: "is off when the flag is empty, even with no paid values",
			environment: { PAID_SIGN_UP_ENABLED: "" },
			result: null,
		},
		{
			label: "reads the plan from the environment when the flag is on",
			environment: completeEnvironment,
			result: {
				appBaseUrl: "https://facilitator.example.test",
				stripeSecretKey: "sk_test_value",
				stripeWebhookSecret: "whsec_test_value",
				plans: [
					{
						id: "standard",
						monthlyAmountExcludingTaxYen: 10000,
						monthlyAmountIncludingTaxYen: 11000,
						includedMeetingMinutes: 600,
						billingPeriod: "monthly",
						stripePriceId: "price_standard",
						stripeTaxRateId: "txr_standard",
					},
				],
			},
		},
	])("$label", ({ environment, result }) => {
		expect(readPaidSignUpConfig(environment)).toEqual(result);
	});

	it("names every missing value when the flag is on", () => {
		expect(() =>
			readPaidSignUpConfig({
				PAID_SIGN_UP_ENABLED: "true",
				APP_BASE_URL: "https://facilitator.example.test",
			}),
		).toThrow(
			"PAID_SIGN_UP_ENABLED is set but these values are missing: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN, PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN, PAID_PLAN_INCLUDED_MEETING_MINUTES, PAID_PLAN_STRIPE_PRICE_ID, PAID_PLAN_STRIPE_TAX_RATE_ID",
		);
	});

	it("names an empty tax rate setting when paid sign-up is enabled", () => {
		expect(() =>
			readPaidSignUpConfig({
				...completeEnvironment,
				PAID_PLAN_STRIPE_TAX_RATE_ID: "",
			}),
		).toThrow("PAID_PLAN_STRIPE_TAX_RATE_ID");
	});

	it.each([
		{
			label: "a non-numeric monthly amount",
			override: { PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN: "ten thousand" },
			name: "PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN",
		},
		{
			label: "a zero included minute count",
			override: { PAID_PLAN_INCLUDED_MEETING_MINUTES: "0" },
			name: "PAID_PLAN_INCLUDED_MEETING_MINUTES",
		},
		{
			label: "a fractional tax-included amount",
			override: { PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN: "11000.5" },
			name: "PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN",
		},
	])("rejects $label and names the value", ({ override, name }) => {
		expect(() =>
			readPaidSignUpConfig({ ...completeEnvironment, ...override }),
		).toThrow(`${name} must be a positive whole number`);
	});
});

describe("readPaidSignUpConfig tax amounts", () => {
	it("refuses a tax-included amount below the tax-excluded amount", () => {
		expect(() =>
			readPaidSignUpConfig({
				...completeEnvironment,
				PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN: "9999",
			}),
		).toThrow(
			"PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN must not be less than PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN",
		);
	});
});

describe("PAID_SIGN_UP_ENABLED switches paid sign-up on only for true or 1", () => {
	it.each([
		{ label: "true", value: "true" },
		{ label: "1", value: "1" },
		{ label: "invited", value: "invited" },
	])("reads the plan when the flag is $label", ({ value }) => {
		expect(
			readPaidSignUpConfig({
				...completeEnvironment,
				PAID_SIGN_UP_ENABLED: value,
				...(value === "invited"
					? { PAID_SIGN_UP_INVITED_EMAILS: "owner@example.com" }
					: {}),
			}),
		).not.toBeNull();
		expect(
			readPaidPlans({ ...completeEnvironment, PAID_SIGN_UP_ENABLED: value }),
		).toHaveLength(1);
	});

	it("keeps the invited app running when its secret is empty or missing", () => {
		for (const invitedEmails of [undefined, ""]) {
			expect(
				readPaidSignUpConfig({
					...completeEnvironment,
					PAID_SIGN_UP_ENABLED: "invited",
					PAID_SIGN_UP_INVITED_EMAILS: invitedEmails,
				}),
			).not.toBeNull();
		}
	});

	it.each([
		{ label: "unset", value: undefined },
		{ label: "empty", value: "" },
		{ label: "false", value: "false" },
		{ label: "0", value: "0" },
	])("is off when the flag is $label", ({ value }) => {
		expect(
			readPaidSignUpConfig({
				...completeEnvironment,
				PAID_SIGN_UP_ENABLED: value,
			}),
		).toBeNull();
	});

	it.each([
		{ label: "unset", value: undefined },
		{ label: "empty", value: "" },
		{ label: "false", value: "false" },
		{ label: "0", value: "0" },
	])(
		"keeps the plan for existing contracts when the flag is $label",
		({ value }) => {
			expect(
				readPaidPlans({ ...completeEnvironment, PAID_SIGN_UP_ENABLED: value }),
			).toEqual([standardPlan]);
		},
	);

	it("returns no plan when no plan value is set, so a base-only deployment needs none", () => {
		expect(readPaidPlans({ PAID_SIGN_UP_ENABLED: "" })).toEqual([]);
		expect(readPaidPlans({})).toEqual([]);
	});

	it("names every missing plan value when only some plan values are set, whatever the flag", () => {
		expect(() =>
			readPaidPlans({
				PAID_SIGN_UP_ENABLED: "",
				PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN: "10000",
				PAID_PLAN_INCLUDED_MEETING_MINUTES: "600",
			}),
		).toThrow(
			"PAID_PLAN values are partly missing: PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN, PAID_PLAN_STRIPE_PRICE_ID, PAID_PLAN_STRIPE_TAX_RATE_ID",
		);
	});

	it.each([
		{ label: "yes", value: "yes" },
		{ label: "TRUE", value: "TRUE" },
		{ label: "on", value: "on" },
		{ label: "2", value: "2" },
		{ label: "a value with a leading space", value: " true" },
	])("names the flag as a configuration error for $label", ({ value }) => {
		expect(() =>
			readPaidSignUpConfig({
				...completeEnvironment,
				PAID_SIGN_UP_ENABLED: value,
			}),
		).toThrow(/PAID_SIGN_UP_ENABLED/);
		expect(() =>
			readPaidPlans({ ...completeEnvironment, PAID_SIGN_UP_ENABLED: value }),
		).toThrow(/PAID_SIGN_UP_ENABLED/);
	});
});

describe("readPaidPlans keeps the configured plan when paid sign-up is off", () => {
	it("returns the configured plan with PAID_SIGN_UP_ENABLED empty, so a contract made earlier still finds its plan", () => {
		expect(
			readPaidPlans({ ...completeEnvironment, PAID_SIGN_UP_ENABLED: "" }),
		).toEqual([standardPlan]);
	});
});
