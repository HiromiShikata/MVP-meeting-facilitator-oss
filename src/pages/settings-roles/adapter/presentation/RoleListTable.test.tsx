import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import RoleListTable from "./RoleListTable";

describe("RoleListTable contract", () => {
	it("renders role names", () => {
		render(
			<RoleListTable
				roles={
					[
						{
							id: "role-owner",
							name: "Owner",
							permissionCount: 7,
							memberCount: 1,
						},
						{
							id: "role-super-admin",
							name: "SuperAdmin",
							permissionCount: 7,
							memberCount: 1,
						},
					] as never
				}
				tenantSlug="kakuu"
				onSelect={() => {}}
			/>,
		);
		expect(screen.getByText("Owner")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "Owner" })).toHaveAttribute(
			"href",
			"/kakuu/settings/roles/role-owner",
		);
		expect(
			screen.getByRole("columnheader", { name: "ロール" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("columnheader", { name: "権限の数" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("columnheader", { name: "人数" }),
		).toBeInTheDocument();
		expect(screen.getAllByText("7")).toHaveLength(2);
		expect(screen.getAllByText("1")).toHaveLength(2);
		expect(screen.getByText("SuperAdmin")).toBeInTheDocument();
	});
});
