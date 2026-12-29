import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CopyValueButton } from "./CopyValueButton";

describe("CopyValueButton", () => {
	const originalClipboard = navigator.clipboard;

	afterEach(() => {
		Object.defineProperty(navigator, "clipboard", {
			value: originalClipboard,
			configurable: true,
		});
	});

	it("copies the value to the clipboard and confirms the copy", async () => {
		const writeText = vi.fn().mockResolvedValue(undefined);
		Object.defineProperty(navigator, "clipboard", {
			value: { writeText },
			configurable: true,
		});
		render(
			<CopyValueButton
				value="https://app.example.com/api/sso/acs"
				label="ACS URL"
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "ACS URL をコピー" }));
		await waitFor(() =>
			expect(writeText).toHaveBeenCalledWith(
				"https://app.example.com/api/sso/acs",
			),
		);
		expect(
			await screen.findByRole("button", { name: "ACS URL をコピーしました" }),
		).toBeInTheDocument();
	});
});
