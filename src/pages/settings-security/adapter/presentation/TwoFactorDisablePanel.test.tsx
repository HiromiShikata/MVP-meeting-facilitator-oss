import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TwoFactorDisablePanel from "./TwoFactorDisablePanel";

describe("TwoFactorDisablePanel", () => {
	it("submits the password and the current code to disable two-factor authentication", () => {
		const onDisable = vi.fn();
		render(<TwoFactorDisablePanel errorMessage={null} onDisable={onDisable} />);
		fireEvent.change(screen.getByLabelText("パスワード"), {
			target: { value: "current-password" },
		});
		fireEvent.change(screen.getByLabelText("認証コード"), {
			target: { value: "654321" },
		});
		fireEvent.click(screen.getByRole("button", { name: "二要素認証を解除" }));
		expect(onDisable).toHaveBeenCalledWith({
			password: "current-password",
			code: "654321",
		});
	});
});
