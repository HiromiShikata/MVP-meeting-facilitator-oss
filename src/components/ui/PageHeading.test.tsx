import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Badge, PageHeading } from "./index";
import "../../style.css";

afterEach(() => {
	cleanup();
});

describe("PageHeading", () => {
	it("is a level 1 heading with the title", () => {
		render(<PageHeading title="請求一覧" />);
		expect(
			screen.getByRole("heading", { level: 1, name: "請求一覧" }),
		).toBeTruthy();
	});

	it("shows the badge when one is given", () => {
		const { container } = render(
			<PageHeading
				title="請求一覧"
				badge={<Badge tone="success">公開中</Badge>}
			/>,
		);
		expect(within(container).getByText("公開中")).toBeTruthy();
	});

	it("shows no badge text when no badge is given", () => {
		const { container } = render(<PageHeading title="請求一覧" />);
		expect(container.textContent).toBe("請求一覧");
	});
});
