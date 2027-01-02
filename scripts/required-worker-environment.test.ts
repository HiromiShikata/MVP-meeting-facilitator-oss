import { describe, expect, it } from "vitest";
import {
	alwaysRequiredEnvironmentNames,
	missingRequiredEnvironmentNames,
	paidSignUpRequiredEnvironmentNames,
	requiredDeployVariableNames,
	optionalDeployVariableNames,
	requiredDeploySecretNames,
} from "./required-worker-environment.mjs";

const allAlways = [...alwaysRequiredEnvironmentNames];
const allPaid = [...paidSignUpRequiredEnvironmentNames];

describe("missingRequiredEnvironmentNames", () => {
	it.each([
		{
			name: "reports nothing when every always-required name is registered",
			registeredNames: allAlways,
			paidSignUpEnabled: false,
			expected: [],
		},
		{
			name: "reports each always-required name that is not registered, in definition order",
			registeredNames: [
				...allAlways.filter((n) => n !== "CODE_HASH_KEY"),
				...allPaid,
			],
			paidSignUpEnabled: true,
			expected: ["CODE_HASH_KEY"],
		},
		{
			name: "does not require paid names while paid sign-up is off",
			registeredNames: allAlways,
			paidSignUpEnabled: false,
			expected: [],
		},
		{
			name: "requires every paid name while paid sign-up is on",
			registeredNames: allAlways,
			paidSignUpEnabled: true,
			expected: allPaid,
		},
		{
			name: "requires the invited email secret for invited sign-up",
			registeredNames: allAlways,
			paidSignUpEnabled: "invited" as never,
			expected: [...allPaid, "PAID_SIGN_UP_INVITED_EMAILS"],
		},
		{
			name: "reports a missing paid name only when paid sign-up is on",
			registeredNames: [...allAlways, ...allPaid.slice(1)],
			paidSignUpEnabled: true,
			expected: [allPaid[0]],
		},
	])("$name", ({ registeredNames, paidSignUpEnabled, expected }) => {
		expect(
			missingRequiredEnvironmentNames({ registeredNames, paidSignUpEnabled }),
		).toEqual(expected);
	});

	it("no longer requires the Resend key", () => {
		expect(allAlways).not.toContain("RESEND_API_KEY");
		expect(allAlways).toEqual(
			expect.arrayContaining([
				"SES_REGION",
				"SES_ACCESS_KEY_ID",
				"SES_SECRET_ACCESS_KEY",
			]),
		);
	});
});

describe("deployment environment contract", () => {
	it("names every deploy variable and optional feature variables", () => {
		expect([...requiredDeployVariableNames]).toEqual([
			"APP_BASE_URL",
			"SES_REGION",
			"MAIL_FROM_ADDRESS",
			"PAID_PLAN_MONTHLY_EXCLUDING_TAX_YEN",
			"PAID_PLAN_MONTHLY_INCLUDING_TAX_YEN",
			"PAID_PLAN_INCLUDED_MEETING_MINUTES",
			"PAID_PLAN_STRIPE_PRICE_ID",
			"PAID_PLAN_STRIPE_TAX_RATE_ID",
			"VOICE_COST_LIMIT_USD",
		]);
		expect([...optionalDeployVariableNames]).toEqual([
			"PAID_SIGN_UP_ENABLED",
			"FACILITATOR_ENABLED",
		]);
	});

	it("requires core secrets always and paid secrets only when enabled", () => {
		expect(requiredDeploySecretNames(false)).toEqual([
			"SECRET_ENCRYPTION_KEY",
			"BOT_API_TOKEN",
			"BOT_PROFILE_ENCRYPTION_KEY",
			"OPENAI_API_KEY",
		]);
		expect(requiredDeploySecretNames(true)).toEqual([
			"SECRET_ENCRYPTION_KEY",
			"BOT_API_TOKEN",
			"BOT_PROFILE_ENCRYPTION_KEY",
			"OPENAI_API_KEY",
			"CODE_HASH_KEY",
			"SES_ACCESS_KEY_ID",
			"SES_SECRET_ACCESS_KEY",
			"OPERATOR_EMAIL",
			"STRIPE_SECRET_KEY",
			"STRIPE_WEBHOOK_SECRET",
		]);
	});
});
