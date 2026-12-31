import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import SidebarNavigation from "./SidebarNavigation";

describe("meeting navigation", () => {
	it("places meetings and facilitators above organization", () => {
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
				paidSignUpEnabled={true}
			/>,
		);
		const links = screen.getAllByRole("link");
		expect(links.map((link) => link.textContent)).toEqual([
			"会議",
			"ファシリテーター",
			"組織",
			"ユーザー",
			"ロール",
			"テナント",
			"セキュリティ",
		]);
		expect(links[0]).toHaveAttribute("href", "/kakuu/meetings");
		expect(links[1]).toHaveAttribute("href", "/kakuu/facilitators");
	});
});
