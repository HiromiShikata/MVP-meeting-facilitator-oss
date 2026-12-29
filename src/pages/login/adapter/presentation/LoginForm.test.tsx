import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import LoginForm from "./LoginForm";

describe("LoginForm contract", () => {
	it("renders Japanese fields and submits typed credentials", () => {
		const onSubmit = vi.fn();
		render(
			<LoginForm onSubmit={onSubmit} errorMessage={null} googleLogin={false} />,
		);
		fireEvent.change(screen.getByLabelText("メール"), {
			target: { value: "aoyama.hanako@platform.example" },
		});
		fireEvent.change(screen.getByLabelText("パスワード"), {
			target: { value: "password" },
		});
		fireEvent.submit(screen.getByRole("form"));
		expect(
			screen.getByRole("heading", { name: "ログイン" }),
		).toBeInTheDocument();
		expect(screen.getByLabelText("メール")).toHaveAttribute(
			"placeholder",
			"メール",
		);
		expect(screen.getByLabelText("パスワード")).toHaveAttribute(
			"placeholder",
			"パスワード",
		);
		expect(
			screen.queryByRole("button", { name: /Google/i }),
		).not.toBeInTheDocument();
		expect(onSubmit).toHaveBeenCalledWith({
			email: "aoyama.hanako@platform.example",
			password: "password",
		});
	});

	it("offers Google login when enabled by the auth config", () => {
		render(
			<LoginForm onSubmit={vi.fn()} errorMessage={null} googleLogin={true} />,
		);
		expect(
			screen.getByRole("button", { name: "Google でログイン" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Google でログイン" }),
		).toHaveAttribute("data-oauth-path", "/api/auth/google");
	});
});
