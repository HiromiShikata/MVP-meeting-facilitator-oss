import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import AccountSummaryCard from "./AccountSummaryCard";

describe("account screen contract", () => {
	it("shows own identity and password change without roles or permissions", () => {
		render(
			<AccountSummaryCard
				name="青山花子"
				email="aoyama.hanako@platform.example"
				passwordChangeAvailable
			/>,
		);
		expect(screen.getByText("青山花子")).toBeInTheDocument();
		expect(
			screen.getByText("aoyama.hanako@platform.example"),
		).toBeInTheDocument();
		expect(screen.queryByText(/ロール|権限/)).not.toBeInTheDocument();
		expect(screen.getByLabelText("パスワードの変更")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "保存" })).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "ログアウト" }),
		).toBeInTheDocument();
	});
});
