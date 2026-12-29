import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SectionCard } from "./index";
import "../../style.css";

afterEach(() => {
	cleanup();
});

describe("SectionCard", () => {
	it("is a region named by its title, with the title as a heading and the children inside", () => {
		render(
			<SectionCard title="請求情報">
				<p>次回請求日 2027-01-31</p>
			</SectionCard>,
		);
		const region = screen.getByRole("region", { name: "請求情報" });
		expect(
			within(region).getByRole("heading", { name: "請求情報" }),
		).toBeTruthy();
		expect(within(region).getByText("次回請求日 2027-01-31")).toBeTruthy();
	});
});
