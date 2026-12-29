import { describe, expect, test } from "vitest";
import { listDescendantOrganizationIds } from "./Organization";

describe("listDescendantOrganizationIds", () => {
	const cases = [
		{
			name: "includes the root and all descendants",
			organizations: [
				{ id: "root", parentId: null },
				{ id: "child", parentId: "root" },
				{ id: "grandchild", parentId: "child" },
				{ id: "other", parentId: null },
			],
			rootId: "root",
			expected: ["root", "child", "grandchild"],
		},
		{
			name: "returns only the selected organization when it has no children",
			organizations: [
				{ id: "root", parentId: null },
				{ id: "other", parentId: null },
			],
			rootId: "root",
			expected: ["root"],
		},
		{
			name: "terminates and returns unique ids for a cycle",
			organizations: [
				{ id: "a", parentId: "b" },
				{ id: "b", parentId: "a" },
				{ id: "outside", parentId: null },
			],
			rootId: "a",
			expected: ["a", "b"],
		},
	];

	for (const testCase of cases) {
		test(testCase.name, () => {
			expect(
				listDescendantOrganizationIds(testCase.organizations, testCase.rootId),
			).toEqual(testCase.expected);
		});
	}
});
