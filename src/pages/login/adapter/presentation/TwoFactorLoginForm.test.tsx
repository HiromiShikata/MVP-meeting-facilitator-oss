import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TwoFactorLoginForm from "./TwoFactorLoginForm";

describe("TwoFactorLoginForm", () => {
	it("submits the typed authentication code and shows the failure message", () => {
		const onSubmit = vi.fn();
		render(
			<TwoFactorLoginForm
				errorMessage="ログインに失敗しました"
				onSubmit={onSubmit}
			/>,
		);
		expect(
			screen.getByRole("heading", { name: "二要素認証" }),
		).toBeInTheDocument();
		expect(screen.getByText("ログインに失敗しました")).toBeInTheDocument();
		fireEvent.change(screen.getByLabelText("認証コード"), {
			target: { value: "123456" },
		});
		fireEvent.click(screen.getByRole("button", { name: "確認してログイン" }));
		expect(onSubmit).toHaveBeenCalledWith("123456");
	});
});
