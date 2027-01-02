import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import CsvUploadConfirmationDialog from "./CsvUploadConfirmationDialog";

describe("CSV upload confirmation dialog layout", () => {
	it("places cancel and import as buttons in one action row", () => {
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
		expect(cancel.parentElement).toBe(importButton.parentElement);
		expect(importButton.parentElement?.querySelector("input")).toBeNull();
	});
});
