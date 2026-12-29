import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PasswordResetForm from "./PasswordResetForm";

describe("PasswordResetForm", () => {
	it("sends the reset mail for the typed email address", () => {
		const onRequestCode = vi.fn();
		render(
			<PasswordResetForm
				errorMessage={null}
				completed={false}
				onRequestCode={onRequestCode}
				onConfirm={vi.fn()}
			/>,
		);
		fireEvent.change(screen.getByLabelText("メールアドレス"), {
			target: { value: "user@example.com" },
		});
		fireEvent.click(screen.getByRole("button", { name: "再設定メールを送信" }));
		expect(onRequestCode).toHaveBeenCalledWith("user@example.com");
	});

	it("does not confirm when the new passwords differ and confirms with the typed values when they match", () => {
		const onConfirm = vi.fn();
		render(
			<PasswordResetForm
				errorMessage={null}
				completed={false}
				onRequestCode={vi.fn()}
				onConfirm={onConfirm}
			/>,
		);
		fireEvent.change(screen.getByLabelText("メールアドレス"), {
			target: { value: "user@example.com" },
		});
		fireEvent.change(screen.getByLabelText("確認コード"), {
			target: { value: "123456" },
		});
		fireEvent.change(screen.getByLabelText("新しいパスワード"), {
			target: { value: "new-password-1" },
		});
		fireEvent.change(screen.getByLabelText("新しいパスワード（確認）"), {
			target: { value: "new-password-2" },
		});
		fireEvent.click(screen.getByRole("button", { name: "パスワードを更新" }));
		expect(onConfirm).not.toHaveBeenCalled();
		expect(
			screen.getByText("新しいパスワードが一致しません"),
		).toBeInTheDocument();

		fireEvent.change(screen.getByLabelText("新しいパスワード（確認）"), {
			target: { value: "new-password-1" },
		});
		fireEvent.click(screen.getByRole("button", { name: "パスワードを更新" }));
		expect(onConfirm).toHaveBeenCalledWith({
			email: "user@example.com",
			code: "123456",
			newPassword: "new-password-1",
		});
	});

	it("shows only the completion message once the password is updated", () => {
		render(
			<PasswordResetForm
				errorMessage={null}
				completed={true}
				onRequestCode={vi.fn()}
				onConfirm={vi.fn()}
			/>,
		);
		expect(screen.getByText("パスワードを更新しました")).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "パスワードを更新" }),
		).not.toBeInTheDocument();
	});
});
