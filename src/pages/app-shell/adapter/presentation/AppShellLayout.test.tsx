import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AppShellLayout from "./AppShellLayout";

describe("mobile app shell contract", () => {
	const renderAppShell = () =>
		render(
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

	it.each([320, 900, 1000, 1100])(
		"offers navigation from the menu at width %i",
		(width) => {
			window.innerWidth = width;
			const { getByRole, queryByRole } = renderAppShell();
			const menuButton = getByRole("button", { name: "メニュー" });
			expect(menuButton).toBeInTheDocument();
			expect(
				queryByRole("navigation", { name: "サイドバー" }),
			).not.toBeInTheDocument();
			fireEvent.click(menuButton);
			expect(getByRole("navigation", { name: "サイドバー" })).toBeVisible();
		},
	);

	it("keeps navigation visible at the desktop breakpoint", () => {
		window.innerWidth = 1101;
		const { getByRole } = renderAppShell();
		expect(getByRole("navigation", { name: "サイドバー" })).toBeVisible();
	});

	it("updates navigation mode after a live resize", () => {
		window.innerWidth = 1101;
		const { getByRole, queryByRole } = renderAppShell();
		expect(getByRole("navigation", { name: "サイドバー" })).toBeVisible();

		act(() => {
			window.innerWidth = 1000;
			window.dispatchEvent(new Event("resize"));
		});
		expect(
			queryByRole("navigation", { name: "サイドバー" }),
		).not.toBeInTheDocument();
		fireEvent.click(getByRole("button", { name: "メニュー" }));
		expect(getByRole("navigation", { name: "サイドバー" })).toBeVisible();

		act(() => {
			window.innerWidth = 1101;
			window.dispatchEvent(new Event("resize"));
		});
		expect(getByRole("navigation", { name: "サイドバー" })).toBeVisible();
	});

	it("closes navigation after choosing a destination", () => {
		window.innerWidth = 1000;
		renderAppShell();
		fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
		fireEvent.click(screen.getByRole("link", { name: "会議" }));
		expect(
			screen.queryByRole("navigation", { name: "サイドバー" }),
		).not.toBeInTheDocument();
	});

	it("keeps the menu button with the header and opens navigation", () => {
		window.innerWidth = 1000;
		render(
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
		const menuButton = screen.getByRole("button", { name: "メニュー" });
		expect(menuButton.closest("header")).not.toBeNull();
		fireEvent.click(menuButton);
		expect(
			screen.getByRole("navigation", { name: "サイドバー" }),
		).toBeVisible();
	});
});
