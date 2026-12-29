import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import CsvUploadConfirmationDialog from "./CsvUploadConfirmationDialog";

describe("CSV upload confirmation dialog layout", () => {
	it("puts cancel as the secondary button and import as the primary one in one row", () => {
		render(
			<CsvUploadConfirmationDialog
				importRows={[]}
				errorRows={[]}
				onCancel={vi.fn()}
				onImport={vi.fn()}
			/>,
		);
		const cancel = screen.getByRole("button", { name: "キャンセル" });
		const importButton = screen.getByRole("button", { name: "取り込む" });
		expect(cancel).toHaveClass("ui-button-secondary");
		expect(importButton).toHaveClass("ui-button-primary");
		expect(importButton.parentElement).toHaveClass("dialog-actions");
		expect(cancel.parentElement).toBe(importButton.parentElement);
	});
});
