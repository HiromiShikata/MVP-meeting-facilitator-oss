import { describe, expect, test } from "vitest";
import { parseOrganizationCsv } from "./OrganizationCsvRow";

describe("parseOrganizationCsv", () => {
	test("accepts a UTF-8 BOM and quoted fields", () => {
		expect(
			parseOrganizationCsv(
				'\ufeff組織名,親の組織名\n"架空商事株式会社",\n"開発","架空商事株式会社"',
			),
		).toEqual({
			ok: true,
			rows: [
				{ name: "架空商事株式会社", parentName: null },
				{ name: "開発", parentName: "架空商事株式会社" },
			],
		});
	});
	const cases = [
		{
			name: "parses roots and children",
			text: "組織名,親の組織名\n架空商事株式会社,\n開発,架空商事株式会社",
			expected: {
				ok: true,
				rows: [
					{ name: "架空商事株式会社", parentName: null },
					{ name: "開発", parentName: "架空商事株式会社" },
				],
			},
		},
		{
			name: "rejects a missing header",
			text: "架空商事株式会社,\n開発,架空商事株式会社",
			errorLine: 1,
		},
		{
			name: "rejects columns other than the exact header",
			text: "組織名,親組織\n架空商事株式会社,",
			errorLine: 1,
		},
		{
			name: "rejects an empty organization name",
			text: "組織名,親の組織名\n,",
			errorLine: 2,
		},
		{
			name: "rejects a parent not defined in the file",
			text: "組織名,親の組織名\n開発,存在しない親",
			errorLine: 2,
		},
		{
			name: "rejects duplicate organization names",
			text: "組織名,親の組織名\n架空商事株式会社,\n架空商事株式会社,",
			errorLine: 3,
		},
		{
			name: "rejects a parent cycle",
			text: "組織名,親の組織名\n開発,架空商事株式会社\n架空商事株式会社,開発",
			errorLine: 2,
		},
	];

	for (const testCase of cases) {
		test(testCase.name, () => {
			const result = parseOrganizationCsv(testCase.text);
			if (testCase.expected) {
				expect(result).toEqual(testCase.expected);
			} else {
				expect(result.ok).toBe(false);
				if (!result.ok) {
					expect(
						result.errors.some((error) => error.line === testCase.errorLine),
					).toBe(true);
					expect(result.errors.every((error) => error.message.length > 0)).toBe(
						true,
					);
				}
			}
		});
	}
});
