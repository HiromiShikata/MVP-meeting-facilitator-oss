const paidSignUpFlag = vi.hoisted(() => ({ enabled: true }));
vi.mock("../../../../components/ui/paidSignUpFlag", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("../../../../components/ui/paidSignUpFlag")
	>()),
	usePaidSignUpEnabled: () => paidSignUpFlag.enabled,
}));
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import FacilitatorsPresentation from "./FacilitatorsPresentation";

describe("FacilitatorsPresentation with no rows", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it.each([1440, 390])(
		"shows the short empty state 'ファシリテーターはありません' and no table at %spx",
		(width) => {
			vi.stubGlobal("innerWidth", width);
			const { container } = render(
				<FacilitatorsPresentation
					tenantSlug="tenant"
					rows={[]}
					onAdd={vi.fn()}
				/>,
			);
			expect(
				screen.getByText("ファシリテーターはありません"),
			).toBeInTheDocument();
			expect(container.querySelector("table")).toBeNull();
		},
	);
});
