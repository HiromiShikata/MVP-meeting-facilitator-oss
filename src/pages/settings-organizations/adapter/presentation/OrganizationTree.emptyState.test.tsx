import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import OrganizationTree from "./OrganizationTree";

describe("OrganizationTree with no rows", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it.each([1440, 390])(
		"shows the short empty state '組織はありません' and no table at %spx",
		(width) => {
			vi.stubGlobal("innerWidth", width);
			const { container } = render(<OrganizationTree rows={[]} />);
			expect(screen.getByText("組織はありません")).toBeInTheDocument();
			expect(container.querySelector("table")).toBeNull();
		},
	);
});
