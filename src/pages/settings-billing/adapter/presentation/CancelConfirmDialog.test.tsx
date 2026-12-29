import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import CancelConfirmDialog from "./CancelConfirmDialog";

describe("CancelConfirmDialog", () => {
	it("states that renewal stops, the period stays usable, and no refund is given", () => {
		render(
			<CancelConfirmDialog
				open
				periodEndLabel="2026年12月31日"
				onConfirm={vi.fn()}
				onBack={vi.fn()}
			/>,
		);
		expect(screen.getByText("契約を解約しますか")).toBeInTheDocument();
		expect(
			screen.getByText(
				/自動更新を停止します。期間末まで利用できます。返金はありません。/,
			),
		).toBeInTheDocument();
	});

	it("calls onConfirm from 解約を確定 and onBack from 戻る", () => {
		const onConfirm = vi.fn();
		const onBack = vi.fn();
		render(
			<CancelConfirmDialog
				open
				periodEndLabel="2026年12月31日"
				onConfirm={onConfirm}
				onBack={onBack}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "解約を確定" }));
		fireEvent.click(screen.getByRole("button", { name: "戻る" }));
		expect(onConfirm).toHaveBeenCalledTimes(1);
		expect(onBack).toHaveBeenCalledTimes(1);
	});
});
