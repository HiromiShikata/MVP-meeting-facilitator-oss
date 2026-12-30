import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import HeaderBar from "./HeaderBar";

describe("HeaderBar contract", () => {
	it("shows plain product and tenant text and the user menu", () => {
		render(
			<HeaderBar
				productName="Facilitator"
				tenantName="架空商事株式会社"
				userName="青山花子"
				onLogout={vi.fn()}
			/>,
		);
		const product = screen.getByText("Facilitator", { exact: true });
		expect(product).toBeInTheDocument();
		const header = screen.getByRole("banner");
		const directProductBrand = Array.from(header.children).find(
			(child) => child.tagName === "STRONG",
		);
		expect(directProductBrand?.textContent).toBe("Facilitator");
		expect(
			product.closest(
				"button, [role=button], [class*=rounded], [class*=border]",
			),
		).toBeNull();
		expect(
			screen.getByText("架空商事株式会社", { exact: true }),
		).toBeInTheDocument();
	});

	it("hides tenant and user name text in the phone header", () => {
		window.innerWidth = 390;
		render(
			<HeaderBar
				productName="Facilitator"
				tenantName="架空商事株式会社"
				userName="青山花子"
				onMenu={() => {}}
				navigationOpen={false}
				onLogout={vi.fn()}
			/>,
		);
		const header = screen.getByRole("banner");
		expect(header).toHaveTextContent("Facilitator");
		expect(header).not.toHaveTextContent("架空商事株式会社");
		expect(header).not.toHaveTextContent("青山花子");
		expect(
			screen.getByRole("button", { name: "ユーザー" }),
		).toBeInTheDocument();
	});
});
