import { describe, expect, test } from "vitest";
import { parseUserCsv } from "./UserCsvRow";

describe("parseUserCsv", () => {
	const validHeader = "氏名,メール,所属の組織名,ロール名,見られる組織名";
	test.each(["SuperAdmin", "Owner"])(
		"rejects protected role %s after CSV quote parsing",
		(roleName) => {
			const result = parseUserCsv(
				`${validHeader}\n青山花子,aoyama.hanako@platform.example,架空商事株式会社,"${roleName}",`,
			);
			expect(result.ok).toBe(false);
			if (!result.ok)
				expect(result.errors.some((error) => error.line === 2)).toBe(true);
		},
	);
	test("accepts a BOM, quoted fields, and several role rows for one email", () => {
		expect(
			parseUserCsv(
				`\ufeff${validHeader}\n"青山花子",aoyama.hanako@platform.example,"架空商事株式会社",Owner,"架空商事株式会社;開発"\n"青山花子",aoyama.hanako@platform.example,"開発",SuperAdmin,"開発"`,
			),
		).toEqual({
			ok: true,
			rows: [
				{
					name: "青山花子",
					email: "aoyama.hanako@platform.example",
					organizationName: "架空商事株式会社",
					roleName: "Owner",
					viewableOrganizationNames: ["架空商事株式会社", "開発"],
				},
				{
					name: "青山花子",
					email: "aoyama.hanako@platform.example",
					organizationName: "開発",
					roleName: "SuperAdmin",
					viewableOrganizationNames: ["開発"],
				},
			],
		});
	});
	const cases = [
		{
			name: "parses multiple viewable organizations",
			text: `${validHeader}\n白石美咲,shiraishi.misaki@kakuu.example,開発,Owner,開発;架空商事株式会社`,
			expected: {
				ok: true,
				rows: [
					{
						name: "白石美咲",
						email: "shiraishi.misaki@kakuu.example",
						organizationName: "開発",
						roleName: "Owner",
						viewableOrganizationNames: ["開発", "架空商事株式会社"],
					},
				],
			},
		},
		{
			name: "parses an empty viewable organization list",
			text: `${validHeader}\n青山花子,aoyama.hanako@platform.example,架空商事株式会社,Owner,`,
			expected: {
				ok: true,
				rows: [
					{
						name: "青山花子",
						email: "aoyama.hanako@platform.example",
						organizationName: "架空商事株式会社",
						roleName: "Owner",
						viewableOrganizationNames: [],
					},
				],
			},
		},
		{
			name: "rejects a missing header",
			text: "白石美咲,shiraishi.misaki@kakuu.example,開発,Owner,",
			errorLine: 1,
		},
		{
			name: "rejects an incorrect header",
			text: "氏名,メール,所属の組織名,ロール名,見られる組織",
			errorLine: 1,
		},
		{
			name: "rejects an invalid email",
			text: `${validHeader}\n白石美咲,shiraishi.misaki@,開発,Owner,`,
			errorLine: 2,
		},
		{
			name: "rejects an empty name",
			text: `${validHeader}\n,shiraishi.misaki@kakuu.example,開発,Owner,`,
			errorLine: 2,
		},
		{
			name: "rejects an empty email",
			text: `${validHeader}\n白石美咲,,開発,Owner,`,
			errorLine: 2,
		},
		{
			name: "rejects an empty organization",
			text: `${validHeader}\n白石美咲,shiraishi.misaki@kakuu.example,,Owner,`,
			errorLine: 2,
		},
		{
			name: "rejects an empty role",
			text: `${validHeader}\n白石美咲,shiraishi.misaki@kakuu.example,開発,,`,
			errorLine: 2,
		},
		{
			name: "rejects a duplicate email",
			text: `${validHeader}\n白石美咲,shiraishi.misaki@kakuu.example,開発,Owner,\n青山花子,shiraishi.misaki@kakuu.example,開発,Owner,`,
			errorLine: 3,
		},
	];

	for (const testCase of cases) {
		test(testCase.name, () => {
			const result = parseUserCsv(testCase.text);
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
	test("rejects an unknown header with a clear error", () => {
		const result = parseUserCsv(
			"氏名,メール,所属の組織名,ロール名,閲覧可能な組織名\n",
		);
		expect(result).toEqual({
			ok: false,
			errors: [{ line: 1, message: "CSV header is invalid" }],
		});
	});
});
