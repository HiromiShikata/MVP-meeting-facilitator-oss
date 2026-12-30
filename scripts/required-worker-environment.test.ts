import { describe, expect, it } from "vitest";
import {
	alwaysRequiredEnvironmentNames,
	missingRequiredEnvironmentNames,
	paidSignUpRequiredEnvironmentNames,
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
