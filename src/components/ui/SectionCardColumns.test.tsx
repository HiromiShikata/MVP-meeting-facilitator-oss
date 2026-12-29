import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SectionCardColumns } from "./index";
import "../../style.css";

afterEach(() => {
	cleanup();
});

describe("SectionCardColumns", () => {
	it("renders all of its children in the given order", () => {
		render(
			<SectionCardColumns>
				<p>first column</p>
				<p>second column</p>
				<p>third column</p>
			</SectionCardColumns>,
		);
		const rendered = screen
			.getAllByText(/^(first|second|third) column$/)
			.map((element) => element.textContent);
		expect(rendered).toEqual(["first column", "second column", "third column"]);
	});
});
