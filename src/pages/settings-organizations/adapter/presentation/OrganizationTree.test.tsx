import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import OrganizationTree from "./OrganizationTree";

describe("OrganizationTree contract", () => {
	it("renders organization names and member counts", () => {
		render(
			<OrganizationTree
				rows={[
					{
						id: "organization-root",
						name: "架空商事株式会社",
						memberCount: 2,
						depth: 0,
					},
					{
						id: "organization-development",
						name: "開発",
						memberCount: 1,
						depth: 1,
					},
				]}
			/>,
		);
		expect(
			screen.getByRole("columnheader", { name: "組織" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("columnheader", { name: "所属人数" }),
		).toBeInTheDocument();
		expect(screen.getByText("└ 架空商事株式会社")).toBeInTheDocument();
		expect(screen.getByText("2")).toBeInTheDocument();
		expect(screen.getByText("1")).toBeInTheDocument();
		expect(screen.getByText("└ 開発").closest("td")).toHaveStyle({
			paddingLeft: "20px",
		});
		expect(screen.getByText("└ 開発")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "CSV をアップロード" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "CSV をダウンロード" }),
		).toBeInTheDocument();
	});
});
