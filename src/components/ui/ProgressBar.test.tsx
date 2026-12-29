import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ProgressBar } from "./index";
import "../../style.css";

afterEach(() => {
	cleanup();
});

function percentWidths(container: HTMLElement): number[] {
	return Array.from(container.querySelectorAll<HTMLElement>("*"))
		.map((element) => element.style.width)
		.filter((width) => width.endsWith("%"))
		.map((width) => Number.parseFloat(width));
}

describe("ProgressBar accessible progressbar", () => {
	it("is a progressbar named by its label with min, max, now and value text", () => {
		render(
			<ProgressBar
				label="利用枠"
				value={30}
				max={100}
				valueText="30 件 / 100 件"
			/>,
		);
		const bar = screen.getByRole("progressbar", { name: "利用枠" });
		expect(bar.getAttribute("aria-valuemin")).toBe("0");
		expect(bar.getAttribute("aria-valuemax")).toBe("100");
		expect(bar.getAttribute("aria-valuenow")).toBe("30");
		expect(bar.getAttribute("aria-valuetext")).toBe("30 件 / 100 件");
	});
});

describe("ProgressBar bounds", () => {
	it.each([
		{ value: 150, max: 100, expectedNow: "100" },
		{ value: 100, max: 100, expectedNow: "100" },
		{ value: -5, max: 100, expectedNow: "0" },
		{ value: 0, max: 0, expectedNow: "0" },
	])(
		"reports value $value of maximum $max as now $expectedNow and never fills beyond 100 percent",
		({ value, max, expectedNow }) => {
			const { container } = render(
				<ProgressBar label="進捗" value={value} max={max} valueText="表示" />,
			);
			const bar = screen.getByRole("progressbar", { name: "進捗" });
			expect(bar.getAttribute("aria-valuemax")).toBe(String(max));
			expect(bar.getAttribute("aria-valuenow")).toBe(expectedNow);
			expect(container.innerHTML).not.toContain("NaN");
			for (const width of percentWidths(container)) {
				expect(Number.isNaN(width)).toBe(false);
				expect(width).toBeLessThanOrEqual(100);
			}
			cleanup();
		},
	);
});

describe("ProgressBar remaining text", () => {
	it("shows the remaining text when it is given", () => {
		render(
			<ProgressBar
				label="利用枠"
				value={30}
				max={100}
				valueText="30 件"
				remainingText="残り 70 件"
			/>,
		);
		expect(screen.getByText("残り 70 件")).toBeTruthy();
	});

	it("does not show remaining text when it is not given", () => {
		const { container } = render(
			<ProgressBar label="利用枠" value={30} max={100} valueText="30 件" />,
		);
		expect(container.textContent).not.toContain("残り");
	});
});
