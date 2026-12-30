import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import TenantListTable from "./TenantListTable";

describe("TenantListTable contract", () => {
	it("renders tenant company names and slugs", () => {
		render(
			<TenantListTable
				tenants={[
					{
						slug: "kakuu",
						companyName: "架空商事株式会社",
						status: "active",
					},
					{
						slug: "stopped-tenant",
						companyName: "停止済み株式会社",
						status: "stopped",
					},
				]}
				onSelect={() => {}}
			/>,
		);
		expect(screen.getByText("架空商事株式会社")).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "架空商事株式会社" }),
		).toHaveAttribute("href", "/admin/tenants/kakuu");
		expect(screen.getByText("kakuu")).toBeInTheDocument();
		expect(screen.getByText("停止済み株式会社")).toBeInTheDocument();
		expect(screen.getAllByText("—")).toHaveLength(1);
		expect(screen.getByText("停止中")).toBeInTheDocument();
		expect(screen.queryByText("active")).not.toBeInTheDocument();
	});
});
