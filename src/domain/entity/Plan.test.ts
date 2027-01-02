import { describe, expect, it } from "vitest";
import { planMonthlyTaxAmountYen, type Plan } from "./Plan";

const planWith = (
	monthlyAmountExcludingTaxYen: number,
	monthlyAmountIncludingTaxYen: number,
): Plan => ({
	id: "standard",
	monthlyAmountExcludingTaxYen,
	monthlyAmountIncludingTaxYen,
	includedMeetingMinutes: 600,
	billingPeriod: "monthly",
	stripePriceId: "price_standard",
});

describe("planMonthlyTaxAmountYen", () => {
	it.each([
		{ label: "a plan with tax", excluding: 10000, including: 11000, tax: 1000 },
		{ label: "a plan without tax", excluding: 10000, including: 10000, tax: 0 },
		{
			label: "a plan with odd yen",
			excluding: 9091,
			including: 10000,
			tax: 909,
		},
	])(
		"returns the tax amount in yen for $label",
		({ excluding, including, tax }) => {
			expect(planMonthlyTaxAmountYen(planWith(excluding, including))).toBe(tax);
		},
	);
});
