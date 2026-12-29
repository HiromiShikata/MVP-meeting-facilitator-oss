import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AppShellLayout from "./AppShellLayout";

const renderLayout = (paidSignUpEnabled: boolean) =>
	render(
		<AppShellLayout
			productName="Facilitator"
			tenantName="架空商事株式会社"
			userName="青山花子"
			tenantSlug="kakuu"
			isSuperAdmin={false}
			userHref="/kakuu/settings/users"
			onLogout={vi.fn()}
			permissions={["viewAuditLog"]}
			paidSignUpEnabled={paidSignUpEnabled}
		>
			<p>架空商事株式会社</p>
		</AppShellLayout>,
	);

describe("app shell passes the access facts to the sidebar", () => {
	it("shows the audit log entry the caller may see while paid sign-up is on", () => {
		renderLayout(true);
		fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
		expect(screen.getByRole("link", { name: "監査ログ" })).toHaveAttribute(
			"href",
			"/kakuu/settings/audit-log",
		);
	});
	it("hides the audit log entry while paid sign-up is off", () => {
		renderLayout(false);
		fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
		expect(
			screen.queryByRole("link", { name: "監査ログ" }),
		).not.toBeInTheDocument();
	});
});
