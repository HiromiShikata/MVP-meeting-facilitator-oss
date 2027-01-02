import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import UserDetailGrantsTable from "./UserDetailGrantsTable";

describe("UserDetailGrantsTable contract", () => {
	it("shows per-grant organization and include-children state", () => {
		render(
			<UserDetailGrantsTable
				grants={[
					{
						roleName: "SuperAdmin",
						organizationName: "全テナント",
						includeChildren: false,
					},
					{
						roleName: "Owner",
						organizationName: "架空商事株式会社",
						includeChildren: true,
					},
				]}
			/>,
		);
		expect(screen.getByText("ロール")).toBeInTheDocument();
		expect(screen.getByText("見られる組織")).toBeInTheDocument();
		expect(screen.getByText("配下を含む")).toBeInTheDocument();
		expect(
			screen.getAllByRole("checkbox", { name: "配下を含む" })[1],
		).toBeChecked();
		expect(
			screen.getByRole("button", { name: "ロールを追加" }),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "保存" })).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "利用を停止" }),
		).toBeInTheDocument();
	});

	it("puts SuperAdmin first with tenant-wide scope and no descendant value", () => {
		const { container } = render(
			<UserDetailGrantsTable
				grants={[
					{
						roleName: "Owner",
						organizationName: "架空商事株式会社",
						includeChildren: true,
					},
					{
						roleName: "SuperAdmin",
						organizationName: "全テナント",
						includeChildren: false,
					},
				]}
				hideSuperAdminIncludeChildren
			/>,
		);
		const firstRow = container.querySelector("tbody tr");
		expect(firstRow).not.toBeNull();
		expect(firstRow?.querySelector("td")?.textContent).toBe("SuperAdmin");
		expect(firstRow?.textContent).toContain("全テナント");
		expect(firstRow?.textContent).toContain("—");
	});
});
