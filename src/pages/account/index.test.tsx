import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AccountPage from "./index";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";

vi.mock("../../adapter/repository/http/facilitatorApiClient", () => ({
	facilitatorApiClient: vi.fn().mockResolvedValue({
		name: "青山花子",
		email: "aoyama.hanako@platform.example",
		tenantName: "架空商事株式会社",
	}),
}));

describe("account screen contract", () => {
	it("renders the account heading and editable account controls", async () => {
		render(<AccountPage tenantSlug="kakuu" />);
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { name: "自分のアカウント" }),
			).toBeInTheDocument(),
		);
		expect(screen.getByLabelText("氏名")).toHaveValue("青山花子");
		expect(screen.getByLabelText("メール")).toHaveValue(
			"aoyama.hanako@platform.example",
		);
		expect(screen.getByLabelText("パスワードの変更")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "保存" })).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "ログアウト" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("heading", { name: "青山花子" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByText("aoyama.hanako@platform.example", { selector: "p" }),
		).not.toBeInTheDocument();
		expect(
			screen.getByRole("heading", { name: "自分のアカウント" })
				.nextElementSibling,
		).not.toHaveClass("ui-card");
	});

	it("requires the current password and sends save and logout actions", async () => {
		const api = vi.mocked(facilitatorApiClient);
		api.mockResolvedValue({
			name: "青山花子",
			email: "aoyama.hanako@platform.example",
			tenantName: "架空商事株式会社",
		});
		render(<AccountPage tenantSlug="kakuu" />);
		await waitFor(() =>
			expect(screen.getByLabelText("氏名")).toBeInTheDocument(),
		);
		fireEvent.change(screen.getByLabelText("パスワードの変更"), {
			target: { value: "new-password" },
		});
		expect(screen.getByLabelText("現在のパスワード")).toBeInTheDocument();
		fireEvent.change(screen.getByLabelText("現在のパスワード"), {
			target: { value: "current-password" },
		});
		fireEvent.click(screen.getByRole("button", { name: "保存" }));
		await waitFor(() =>
			expect(api).toHaveBeenCalledWith(
				"/me",
				expect.objectContaining({ method: "PUT" }),
			),
		);
		fireEvent.click(screen.getByRole("button", { name: "ログアウト" }));
		await waitFor(() =>
			expect(api).toHaveBeenCalledWith(
				"/logout",
				expect.objectContaining({ method: "POST" }),
			),
		);
	});

	it("saves name and email without sending password fields", async () => {
		const api = vi.mocked(facilitatorApiClient);
		api.mockResolvedValue({
			name: "青山花子",
			email: "aoyama.hanako@platform.example",
			tenantName: "架空商事株式会社",
		});
		render(<AccountPage tenantSlug="kakuu" />);
		await waitFor(() =>
			expect(screen.getByLabelText("氏名")).toBeInTheDocument(),
		);
		fireEvent.change(screen.getByLabelText("氏名"), {
			target: { value: "更新後の氏名" },
		});
		fireEvent.change(screen.getByLabelText("メール"), {
			target: { value: "updated@example.com" },
		});
		fireEvent.click(screen.getByRole("button", { name: "保存" }));
		await waitFor(() =>
			expect(api).toHaveBeenCalledWith(
				"/me",
				expect.objectContaining({
					method: "PUT",
					body: JSON.stringify({
						name: "更新後の氏名",
						email: "updated@example.com",
					}),
				}),
			),
		);
	});
});
