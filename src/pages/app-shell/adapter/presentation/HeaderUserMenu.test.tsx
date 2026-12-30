import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import HeaderUserMenu from "./HeaderUserMenu";

describe("HeaderUserMenu contract", () => {
	it("opens account and logout actions", () => {
		const onLogout = vi.fn();
		render(
			<HeaderUserMenu
				userName="青山花子"
				onAccount={() => {}}
				onLogout={onLogout}
			/>,
		);
		const trigger = screen.getByRole("button", { name: /青山花子/ });
		expect(trigger).toHaveTextContent("青山花子");
		expect(trigger.textContent).toContain("▼");
		fireEvent.click(trigger);
		expect(screen.getByRole("menu")).toHaveClass("ui-menu");
		expect(
			screen.getByRole("menuitem", { name: "自分のアカウント" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("menuitem", { name: "自分のアカウント" }),
		).toHaveClass("ui-menu-item");
		expect(screen.getByRole("menuitem", { name: "ログアウト" })).toHaveClass(
			"ui-menu-item",
		);
		expect(
			screen.getByRole("menuitem", { name: "自分のアカウント" }).tagName,
		).toBe(screen.getByRole("menuitem", { name: "ログアウト" }).tagName);
		fireEvent.keyDown(trigger, { key: "Escape" });
		expect(
			screen.queryByRole("menuitem", { name: "ログアウト" }),
		).not.toBeInTheDocument();
		fireEvent.click(trigger);
		fireEvent.click(screen.getByRole("menuitem", { name: "ログアウト" }));
		expect(onLogout).toHaveBeenCalledOnce();
	});
});
