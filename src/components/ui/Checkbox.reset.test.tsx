import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { Checkbox } from "./index";

describe("Checkbox keeps its own box size", () => {
	beforeAll(() => {
		const style = document.createElement("style");
		style.textContent = readFileSync(
			resolve(process.cwd(), "src/style.css"),
			"utf8",
		);
		document.head.appendChild(style);
		document.documentElement.setAttribute("data-paid-sign-up", "on");
	});
	afterEach(() => {
		document.body.innerHTML = "";
	});
	it("removes the global button padding from the checkbox box", () => {
		render(<Checkbox aria-label="同意する" />);
		expect(
			getComputedStyle(screen.getByRole("checkbox", { name: "同意する" }))
				.paddingLeft,
		).toBe("0px");
	});
});
