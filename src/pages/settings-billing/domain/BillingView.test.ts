import { describe, expect, it } from "vitest";
import {
	billingActionsOf,
	hoursLabel,
	nextRenewalIso,
	usageRatio,
} from "./BillingView";

describe("billingActionsOf", () => {
	it.each([
		{
			status: null,
			expected: {
				cancel: false,
				withdraw: false,
				portal: false,
				checkout: false,
			},
		},
		{
			status: "active" as const,
			expected: {
				cancel: true,
				withdraw: false,
				portal: true,
				checkout: false,
			},
		},
		{
			status: "cancelScheduled" as const,
			expected: {
				cancel: false,
				withdraw: true,
				portal: true,
				checkout: false,
			},
		},
		{
			status: "paymentFailed" as const,
			expected: {
				cancel: false,
				withdraw: false,
				portal: true,
				checkout: false,
			},
		},
		{
			status: "awaitingPayment" as const,
			expected: {
				cancel: false,
				withdraw: false,
				portal: false,
				checkout: true,
			},
		},
		{
			status: "ended" as const,
			expected: {
				cancel: false,
				withdraw: false,
				portal: false,
				checkout: true,
			},
		},
	])("returns actions for $status", ({ status, expected }) => {
		expect(billingActionsOf(status)).toEqual(expected);
	});
});

describe("usageRatio", () => {
	it.each([
		{ used: 0, included: 1800, expected: 0 },
		{ used: 1224, included: 1800, expected: 0.68 },
		{ used: 2000, included: 1800, expected: 1 },
		{ used: 10, included: 0, expected: 0 },
	])(
		"usage $used of $included is $expected",
		({ used, included, expected }) => {
			expect(usageRatio(used, included)).toBeCloseTo(expected, 5);
		},
	);
});

describe("hoursLabel", () => {
	it.each([
		{ minutes: 1224, expected: "20.4" },
		{ minutes: 1800, expected: "30" },
		{ minutes: 0, expected: "0" },
	])("$minutes minutes is $expected hours", ({ minutes, expected }) => {
		expect(hoursLabel(minutes)).toBe(expected);
	});
});

describe("nextRenewalIso", () => {
	it("is the instant right after the period end", () => {
		expect(nextRenewalIso("2026-12-31T14:59:59.999Z")).toBe(
			"2026-12-31T15:00:00.000Z",
		);
	});
});
