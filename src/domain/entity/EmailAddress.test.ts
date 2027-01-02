import { describe, expect, it } from "vitest";
import { isEmailAddressFormat } from "./EmailAddress";

describe("isEmailAddressFormat", () => {
	it.each([
		{ value: "buyer@example.com", expected: true },
		{ value: "buyer@sub.example.test", expected: true },
		{ value: "buyer.example.com", expected: false },
		{ value: "buyer@", expected: false },
		{ value: "@example.com", expected: false },
		{ value: "buyer@example", expected: false },
		{ value: "buy er@example.com", expected: false },
		{ value: "buyer@exa@mple.com", expected: false },
		{ value: "", expected: false },
	])("$value gives $expected", ({ value, expected }) => {
		expect(isEmailAddressFormat(value)).toBe(expected);
	});
});
