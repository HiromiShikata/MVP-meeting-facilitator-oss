import { describe, expect, it } from "vitest";
import { buildAppPath, parseAppRoute } from "./appRoute";

describe("app route contract", () => {
	const loginCases = [
		["/", "", { screen: "login" }],
		["/login", "", { screen: "login" }],
	] as const;
	const cases = [
		["/account", "", { screen: "account" }],
		[
			"/invitations/invitation-token",
			"",
			{ screen: "invitationAccept", token: "invitation-token" },
		],
		[
			"/kakuu/settings/organizations",
			"",
			{ screen: "settingsOrganizations", tenantSlug: "kakuu" },
		],
		[
			"/kakuu/settings/users?q=%E9%9D%92%E5%B1%B1&organization=%E9%96%8B%E7%99%BA",
			"",
			{
				screen: "settingsUsers",
				tenantSlug: "kakuu",
				q: "青山",
				organization: "開発",
			},
		],
		[
			"/kakuu/settings/users/user-shiraishi",
			"",
			{
				screen: "settingsUserDetail",
				tenantSlug: "kakuu",
				userId: "user-shiraishi",
			},
		],
		[
			"/kakuu/settings/roles",
			"",
			{ screen: "settingsRoles", tenantSlug: "kakuu" },
		],
		[
			"/kakuu/settings/roles/role-owner",
			"",
			{
				screen: "settingsRoleDetail",
				tenantSlug: "kakuu",
				roleId: "role-owner",
			},
		],
		[
			"/kakuu/settings/tenant",
			"",
			{ screen: "settingsTenant", tenantSlug: "kakuu" },
		],
		["/admin/tenants", "", { screen: "adminTenants" }],
		[
			"/admin/tenants/kakuu",
			"",
			{ screen: "adminTenantDetail", slug: "kakuu" },
		],
	] as const;
	it.each([...loginCases, ...cases])(
		"parses %s",
		(pathname, search, expected) =>
			expect(parseAppRoute(pathname, search)).toEqual(expected),
	);
	it.each([
		["/settings/users", ""],
		["/invite/invitation-token", ""],
	])("rejects legacy path %s", (pathname, search) =>
		expect(parseAppRoute(pathname, search)).toEqual({ screen: "notFound" }),
	);
	it.each(cases)("builds %s", (pathname, _search, route) =>
		expect(buildAppPath(route)).toBe(pathname),
	);
});
