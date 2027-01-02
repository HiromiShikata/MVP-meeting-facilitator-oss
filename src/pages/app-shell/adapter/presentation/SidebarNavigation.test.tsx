import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import SidebarNavigation from "./SidebarNavigation";

describe("SidebarNavigation contract", () => {
	it("links only to in-scope tenant settings", () => {
		render(
			<SidebarNavigation
				tenantSlug="kakuu"
				isSuperAdmin={false}
				permissions={[
					"inviteAndManageUsers",
					"manageOrganizations",
					"manageRoles",
					"manageTenantSettings",
				]}
			/>,
		);
		expect(screen.getByRole("link", { name: "組織" })).toHaveAttribute(
			"href",
			"/kakuu/settings/organizations",
		);
		expect(screen.getByRole("link", { name: "ユーザー" })).toHaveAttribute(
			"href",
			"/kakuu/settings/users",
		);
		expect(
			screen.queryByRole("link", { name: "テナント一覧" }),
		).not.toBeInTheDocument();
	});

	it("marks the current route active and keeps SuperAdmin navigation on role detail", () => {
		render(
			<SidebarNavigation
				{...({
					tenantSlug: "kakuu",
					isSuperAdmin: true,
					permissions: [
						"inviteAndManageUsers",
						"manageOrganizations",
						"manageRoles",
						"manageTenantSettings",
					],
					currentPath: "/kakuu/settings/roles/role-owner",
				} as never)}
			/>,
		);
		expect(screen.getByRole("link", { name: "ロール" })).toHaveAttribute(
			"aria-current",
			"page",
		);
		for (const label of [
			"ユーザー",
			"組織",
			"ロール",
			"テナント",
			"テナント一覧",
		])
			expect(screen.getByRole("link", { name: label })).toBeInTheDocument();
	});
});
