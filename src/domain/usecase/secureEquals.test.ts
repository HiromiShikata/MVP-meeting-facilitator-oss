import { describe, expect, it } from "vitest";
import { secureEquals } from "./secureEquals";

describe("secureEquals", () => {
	it.each([
		["equal values", "abc123", "abc123", true],
		["different values of equal length", "abc123", "abc124", false],
		["a prefix of the other value", "abc", "abc123", false],
		["an empty value against a non-empty one", "", "a", false],
		["two empty values", "", "", true],
	])("compares %s", (_label, left, right, expected) => {
		expect(secureEquals(left, right)).toBe(expected);
	});
});
