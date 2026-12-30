import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import RoleUserList from "./RoleUserList";

describe("RoleUserList contract", () => {
	it("renders users assigned to the role", () => {
		render(
			<RoleUserList
				users={[
					{
						id: "user-aoyama",
						name: "青山花子",
						email: "aoyama.hanako@platform.example",
					},
				]}
			/>,
		);
		expect(screen.getByText("青山花子")).toBeInTheDocument();
		expect(screen.queryByRole("list")).not.toBeInTheDocument();
	});
});
