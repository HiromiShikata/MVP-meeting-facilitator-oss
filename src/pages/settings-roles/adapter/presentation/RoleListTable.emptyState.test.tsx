import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RoleListTable from "./RoleListTable";

describe("RoleListTable with no rows", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it.each([1440, 390])(
		"shows the short empty state 'ロールはありません' and no table at %spx",
		(width) => {
			vi.stubGlobal("innerWidth", width);
			const { container } = render(
				<RoleListTable roles={[]} tenantSlug="tenant" />,
			);
			expect(screen.getByText("ロールはありません")).toBeInTheDocument();
			expect(container.querySelector("table")).toBeNull();
		},
	);
});
