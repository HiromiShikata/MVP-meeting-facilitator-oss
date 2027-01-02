import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import LoginForm from "./LoginForm";

describe("LoginForm sign-up entry point", () => {
	it("links to the sign-up page when paid sign-up is enabled", () => {
		render(
			<LoginForm
				onSubmit={vi.fn()}
				errorMessage={null}
				googleLogin={false}
				paidSignUpEnabled={true}
			/>,
		);
		expect(screen.getByRole("link", { name: "新規登録" })).toHaveAttribute(
			"href",
			"/signup",
		);
	});

	it("does not link to the sign-up page while paid sign-up is off", () => {
		render(
			<LoginForm
				onSubmit={vi.fn()}
				errorMessage={null}
				googleLogin={false}
				paidSignUpEnabled={false}
			/>,
		);
		expect(
			screen.queryByRole("link", { name: "新規登録" }),
		).not.toBeInTheDocument();
	});
});
