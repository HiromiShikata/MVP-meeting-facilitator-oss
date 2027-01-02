import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ProductBrand } from "./index";
import "../../style.css";

afterEach(() => {
	cleanup();
});

describe("ProductBrand", () => {
	it("announces the product name exactly once", () => {
		const { container } = render(<ProductBrand productName="Facilitator" />);
		expect(screen.getAllByText("Facilitator")).toHaveLength(1);
		expect(container.textContent?.split("Facilitator")).toHaveLength(2);
	});

	it("hides the F mark from assistive technology", () => {
		const { container } = render(<ProductBrand productName="Facilitator" />);
		const hidden = container.querySelectorAll('[aria-hidden="true"]');
		expect(hidden).toHaveLength(1);
		expect(hidden[0]?.textContent).toBe("F");
	});
});
