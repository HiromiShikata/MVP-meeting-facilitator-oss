import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import CsvUploadConfirmationDialog from "./CsvUploadConfirmationDialog";

describe("CSV confirmation contract", () => {
	it("lists import and error rows and fires actions", () => {
		const onCancel = vi.fn();
		const onImport = vi.fn();
		render(
			<CsvUploadConfirmationDialog
				importRows={[{ line: 2, values: ["開発"] }]}
				errorRows={[{ line: 3, message: "組織が存在しません" }]}
				onCancel={onCancel}
				onImport={onImport}
			/>,
		);
		const dialog = screen.getByRole("dialog");
		expect(dialog.querySelector('input[type="file"]')).toBeNull();
		expect(screen.getByText("CSV のアップロード確認")).toBeInTheDocument();
		expect(screen.getByText("取り込む行")).toBeInTheDocument();
		expect(screen.getByText("エラーの行")).toBeInTheDocument();
		expect(screen.getByRole("table")).toBeInTheDocument();
		expect(
			screen.getAllByRole("columnheader").map((header) => header.textContent),
		).toEqual(["取り込む行", "エラーの行"]);
		expect(screen.getByText("2")).toBeInTheDocument();
		expect(screen.getByText("開発")).toBeInTheDocument();
		expect(screen.getByText("3")).toBeInTheDocument();
		expect(screen.getByText(/組織が存在しません/)).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
		fireEvent.click(screen.getByRole("button", { name: "取り込む" }));
		expect(onCancel).toHaveBeenCalledOnce();
		expect(onImport).toHaveBeenCalledOnce();
	});

	it("renders one table row for each imported or rejected line", () => {
		render(
			<CsvUploadConfirmationDialog
				importRows={[
					{ line: 2, values: ["開発"] },
					{ line: 3, values: ["営業"] },
				]}
				errorRows={[{ line: 4, message: "組織が存在しません" }]}
				onCancel={() => {}}
				onImport={() => {}}
			/>,
		);
		expect(screen.getByRole("table").querySelectorAll("tbody tr")).toHaveLength(
			3,
		);
	});

	it("shows an em dash when there are no rows to report", () => {
		render(
			<CsvUploadConfirmationDialog
				importRows={[]}
				errorRows={[]}
				onCancel={() => {}}
				onImport={() => {}}
			/>,
		);
		expect(screen.getAllByText("—")).toHaveLength(2);
	});

	it.each([375, 1280])(
		"wraps long row values without hiding their full text at width %i",
		(width) => {
			window.innerWidth = width;
			const longName =
				"非常に長い組織名が次の列へ重ならないことを確認するための値";
			const longEmail =
				"very-long-email-address-that-must-remain-readable@example.example.com";
			const longError =
				"このエラーメッセージも次の列へ重ならず全文を読める必要があります";
			render(
				<CsvUploadConfirmationDialog
					importRows={[{ line: 12, values: [longName, longEmail] }]}
					errorRows={[{ line: 13, message: longError }]}
					onCancel={() => {}}
					onImport={() => {}}
				/>,
			);

			const bodyCells = screen.getByRole("table").querySelectorAll("tbody td");
			expect(bodyCells).toHaveLength(6);
			for (const cell of bodyCells) {
				expect(cell).not.toHaveStyle({ whiteSpace: "nowrap" });
			}
			expect(screen.getByText(longName, { exact: false })).toBeInTheDocument();
			expect(screen.getByText(longEmail, { exact: false })).toBeInTheDocument();
			expect(screen.getByText(`13 ${longError}`)).toBeInTheDocument();
		},
	);
});
