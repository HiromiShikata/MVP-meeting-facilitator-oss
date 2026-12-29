import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "./index";
import "../../style.css";

describe("primary button contract", () => {
	it("uses the Facilitator navy primary color", () => {
		render(<Button>保存</Button>);
		expect(getComputedStyle(screen.getByText("保存")).backgroundColor).toBe(
			"rgb(27, 42, 65)",
		);
	});
});
