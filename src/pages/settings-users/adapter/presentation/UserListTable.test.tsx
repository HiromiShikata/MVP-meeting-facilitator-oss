import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import UserListTable from "./UserListTable";

describe("UserListTable contract", () => {
	it("renders contract columns and values", () => {
		render(
			<UserListTable
				rows={[
					{
						id: "user-aoyama",
						name: "青山花子",
						email: "aoyama.hanako@platform.example",
						organizationName: "架空商事株式会社",
						roleNames: ["Owner", "SuperAdmin"],
						status: "active",
					},
					{
						id: "user-shiraishi",
						name: "白石美咲",
						email: "shiraishi.misaki@kakuu.example",
						organizationName: "開発",
						roleNames: [],
						status: "suspended",
					},
				]}
				onSelect={() => {}}
			/>,
		);
		for (const label of ["氏名", "メール", "所属", "ロール", "状態"])
			expect(screen.getAllByText(label).length).toBeGreaterThan(0);
		expect(screen.getByText("青山花子")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "青山花子" })).toHaveAttribute(
			"href",
			"/settings/users/user-aoyama",
		);
		expect(screen.getByText("Owner / SuperAdmin")).toBeInTheDocument();
		expect(screen.getByText("—")).toBeInTheDocument();
		expect(screen.getByText("停止中")).toBeInTheDocument();
		expect(screen.queryByText("active")).not.toBeInTheDocument();
	});
});
