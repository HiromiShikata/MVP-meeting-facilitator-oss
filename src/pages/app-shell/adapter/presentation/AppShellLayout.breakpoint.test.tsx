import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AppShellLayout from "./AppShellLayout";

const renderAtWidth = (width: number) => {
	window.innerWidth = width;
	return render(
		<AppShellLayout
			productName="Facilitator"
			tenantName="架空商事株式会社"
			userName="青山花子"
			tenantSlug="kakuu"
			isSuperAdmin={false}
			userHref="/kakuu/settings/users"
			onLogout={vi.fn()}
		>
			<p>架空商事株式会社</p>
		</AppShellLayout>,
	);
};

describe("app shell breakpoint agrees with the mobile menu CSS", () => {
	afterEach(() => {
		window.innerWidth = 1024;
	});
	it.each([
		[800, false],
		[900, false],
		[1100, false],
		[1101, true],
	])(
		"shows the sidebar without the menu at %spx: %s",
		(width, sidebarShown) => {
			renderAtWidth(width);
			expect(
				screen.queryByRole("navigation", { name: "サイドバー" }) !== null,
			).toBe(sidebarShown);
		},
	);
});
