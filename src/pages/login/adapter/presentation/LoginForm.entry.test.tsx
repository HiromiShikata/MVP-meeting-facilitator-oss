import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import LoginForm from "./LoginForm";

describe("LoginForm entry points", () => {
	it("links to the password reset page", () => {
		render(
			<LoginForm
				onSubmit={vi.fn()}
				errorMessage={null}
				googleLogin={false}
				paidSignUpEnabled={true}
			/>,
		);
		expect(
			screen.getByRole("link", { name: "パスワードを忘れた場合" }),
		).toHaveAttribute("href", "/password-reset");
	});

	it("offers company SSO login for the tenant named in the login link", () => {
		render(
			<LoginForm
				onSubmit={vi.fn()}
				errorMessage={null}
				googleLogin={false}
				ssoTenantSlug="example-tenant"
				paidSignUpEnabled={true}
			/>,
		);
		expect(
			screen.getByRole("button", { name: "会社の SSO でログイン" }),
		).toHaveAttribute("data-sso-path", "/api/sso/example-tenant/start");
	});

	it("does not offer company SSO login without a tenant", () => {
		render(
			<LoginForm onSubmit={vi.fn()} errorMessage={null} googleLogin={false} />,
		);
		expect(
			screen.queryByRole("button", { name: "会社の SSO でログイン" }),
		).not.toBeInTheDocument();
	});
});
