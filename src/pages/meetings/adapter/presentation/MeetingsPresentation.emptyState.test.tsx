const paidSignUpFlag = vi.hoisted(() => ({ enabled: true }));
vi.mock("../../../../components/ui/paidSignUpFlag", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("../../../../components/ui/paidSignUpFlag")
	>()),
	usePaidSignUpEnabled: () => paidSignUpFlag.enabled,
}));
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as stories from "./MeetingsPresentation.stories";
import MeetingsPresentation from "./MeetingsPresentation";

describe("MeetingsPresentation with no rows", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it.each([1440, 390])(
		"shows the short empty state '会議はありません' and no table at %spx",
		(width) => {
			vi.stubGlobal("innerWidth", width);
			const { container } = render(
				<MeetingsPresentation {...stories.Default.args} />,
			);
			expect(screen.getByText("会議はありません")).toBeInTheDocument();
			expect(container.querySelector("table")).toBeNull();
		},
	);
});
