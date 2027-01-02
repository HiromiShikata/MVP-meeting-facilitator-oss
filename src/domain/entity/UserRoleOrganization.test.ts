import { describe, expect, test } from "vitest";
import { resolveViewableOrganizationIds } from "./UserRoleOrganization";

describe("resolveViewableOrganizationIds", () => {
	const organizations = [
		{ id: "root", parentId: null },
		{ id: "child", parentId: "root" },
		{ id: "grandchild", parentId: "child" },
		{ id: "other", parentId: null },
	];
	const cases = [
		{
			name: "returns selected ids without children",
			grant: { organizationIds: ["root"], includeChildren: false },
			expected: ["root"],
		},
		{
			name: "expands selected ids to descendants",
			grant: { organizationIds: ["root"], includeChildren: true },
			expected: ["root", "child", "grandchild"],
		},
		{
			name: "deduplicates overlapping selections",
			grant: { organizationIds: ["root", "child"], includeChildren: true },
			expected: ["root", "child", "grandchild"],
		},
		{
			name: "handles multiple roots",
			grant: { organizationIds: ["root", "other"], includeChildren: true },
			expected: ["root", "child", "grandchild", "other"],
		},
	];

	for (const testCase of cases) {
		test(testCase.name, () => {
			expect(
				resolveViewableOrganizationIds(testCase.grant, organizations),
			).toEqual(testCase.expected);
		});
	}
});
