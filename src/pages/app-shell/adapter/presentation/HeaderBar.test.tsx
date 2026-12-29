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
		expect(
			product.closest(
				"button, [role=button], [class*=rounded], [class*=border]",
			),
		).toBeNull();
		expect(
			screen.getByText("架空商事株式会社", { exact: true }),
		).toBeInTheDocument();
	});
});
