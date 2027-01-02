import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import UserDetailProfile from "./UserDetailProfile";

describe("UserDetailProfile contract", () => {
	it("shows the user's name, email, and organization", () => {
		render(
			<UserDetailProfile
				name="青山花子"
				email="aoyama.hanako@platform.example"
				organizationName="架空商事株式会社"
			/>,
		);
		expect(
			screen.getByRole("heading", { name: "青山花子" }),
		).toBeInTheDocument();
		expect(screen.getByRole("textbox", { name: "メール" })).toHaveValue(
			"aoyama.hanako@platform.example",
		);
		expect(screen.getByRole("textbox", { name: "所属組織" })).toHaveValue(
			"架空商事株式会社",
		);
	});
});
