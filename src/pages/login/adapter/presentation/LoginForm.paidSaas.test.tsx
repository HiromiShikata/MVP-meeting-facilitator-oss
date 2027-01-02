import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import LoginForm from "./LoginForm";

const renderForm = (paidSignUpEnabled: boolean) =>
	render(
		<LoginForm
			onSubmit={() => undefined}
			errorMessage={null}
			googleLogin={false}
			ssoTenantSlug="kakuu"
			paidSignUpEnabled={paidSignUpEnabled}
		/>,
	);

describe("LoginForm paid SaaS entries", () => {
	it("hides the password reset link, sign-up link and SSO button while the flag is off", () => {
		const { container } = renderForm(false);
		expect(
			screen.queryByRole("link", { name: "パスワードを忘れた場合" }),
		).toBeNull();
		expect(screen.queryByRole("link", { name: "新規登録" })).toBeNull();
		expect(container.querySelector("[data-sso-path]")).toBeNull();
		expect(screen.queryByText("または")).toBeNull();
	});

	it("shows the password reset link, sign-up link and SSO button while the flag is on", () => {
		const { container } = renderForm(true);
		expect(
			screen.getByRole("link", { name: "パスワードを忘れた場合" }),
		).toHaveAttribute("href", "/password-reset");
		expect(screen.getByRole("link", { name: "新規登録" })).toHaveAttribute(
			"href",
			"/signup",
		);
		expect(container.querySelector("[data-sso-path]")).toHaveAttribute(
			"data-sso-path",
			"/api/sso/kakuu/start",
		);
	});
});
