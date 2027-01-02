import { describe, expect, it } from "vitest";
import { resolveUserRoleOrganizationVisibility } from "./UserRoleOrganizationVisibility";

describe("UserRoleOrganization visibility contract", () => {
	it("does not make a user's own affiliation visible without a grant", () => {
		expect(
			resolveUserRoleOrganizationVisibility(
				["organization-affiliation"],
				[],
				[{ id: "organization-affiliation", parentId: null }],
			),
		).toEqual([]);
	});
	it("keeps several own organizations and expands each grant independently", () => {
		expect(
			resolveUserRoleOrganizationVisibility(
				["organization-root", "organization-development"],
				[
					{ organizationId: "organization-root", includeChildren: true },
					{
						organizationId: "organization-development",
						includeChildren: false,
					},
				],
				[
					{ id: "organization-root", parentId: null },
					{ id: "organization-development", parentId: "organization-root" },
					{ id: "organization-child", parentId: "organization-development" },
				],
			),
		).toEqual([
			"organization-root",
			"organization-development",
			"organization-child",
		]);
	});
});
