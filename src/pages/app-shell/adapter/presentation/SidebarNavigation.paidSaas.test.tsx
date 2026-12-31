import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { PermissionKey } from "../../../../domain/entity/Permission";
import SidebarNavigation from "./SidebarNavigation";

const paidEntries = ["契約と支払い", "データのエクスポート", "SSO", "監査ログ"];
const everyoneEntry = "セキュリティ";

const linkNamesOf = (container: HTMLElement) =>
	Array.from(container.querySelectorAll("nav a")).map((link) =>
		link.textContent?.trim(),
	);

describe("SidebarNavigation paid SaaS entries", () => {
	it("lists the new entries after the present items in the fixed order", () => {
		const { container } = render(
			<SidebarNavigation
				tenantSlug="kakuu"
				isSuperAdmin={true}
				permissions={[
					"inviteAndManageUsers",
					"manageOrganizations",
					"manageRoles",
					"manageTenantSettings",
					"manageContract",
					"exportTenantData",
					"manageIdentityProvider",
					"viewAuditLog",
				]}
				paidSignUpEnabled={true}
			/>,
		);
		expect(linkNamesOf(container)).toEqual([
			"会議",
			"ファシリテーター",
			"組織",
			"ユーザー",
			"ロール",
			"テナント",
			"テナント一覧",
			"契約と支払い",
			"データのエクスポート",
			"セキュリティ",
			"SSO",
			"監査ログ",
		]);
	});

	it.each([
		["manageContract", "契約と支払い", "/kakuu/settings/billing"],
		["exportTenantData", "データのエクスポート", "/kakuu/settings/data-export"],
		["manageIdentityProvider", "SSO", "/kakuu/settings/sso"],
		["viewAuditLog", "監査ログ", "/kakuu/settings/audit-log"],
	] as const)(
		"shows %s entry only for that permission",
		(permission: PermissionKey, label, href) => {
			render(
				<SidebarNavigation
					tenantSlug="kakuu"
					isSuperAdmin={false}
					permissions={[permission]}
					paidSignUpEnabled={true}
				/>,
			);
			expect(screen.getByRole("link", { name: label })).toHaveAttribute(
				"href",
				href,
			);
			for (const other of paidEntries.filter((entry) => entry !== label))
				expect(
					screen.queryByRole("link", { name: other }),
				).not.toBeInTheDocument();
		},
	);

	it("shows the security entry to everybody, even with no permissions", () => {
		render(
			<SidebarNavigation
				tenantSlug="kakuu"
				isSuperAdmin={false}
				permissions={[]}
				paidSignUpEnabled={true}
			/>,
		);
		expect(screen.getByRole("link", { name: everyoneEntry })).toHaveAttribute(
			"href",
			"/kakuu/settings/security",
		);
		for (const label of paidEntries)
			expect(
				screen.queryByRole("link", { name: label }),
			).not.toBeInTheDocument();
	});

	it("hides every paid entry while paid sign-up is off, even with the permissions", () => {
		const { container } = render(
			<SidebarNavigation
				tenantSlug="kakuu"
				isSuperAdmin={false}
				permissions={[
					"inviteAndManageUsers",
					"manageOrganizations",
					"manageRoles",
					"manageTenantSettings",
					"manageContract",
					"exportTenantData",
					"manageIdentityProvider",
					"viewAuditLog",
				]}
				paidSignUpEnabled={false}
			/>,
		);
		expect(linkNamesOf(container)).toEqual([
			"会議",
			"ファシリテーター",
			"組織",
			"ユーザー",
			"ロール",
			"テナント",
		]);
	});
});
