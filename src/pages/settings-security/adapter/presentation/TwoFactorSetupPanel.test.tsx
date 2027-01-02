import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TwoFactorSetupPanel from "./TwoFactorSetupPanel";

describe("TwoFactorSetupPanel", () => {
	it("shows the QR code, the manual key and submits the typed code", () => {
		const onEnable = vi.fn();
		render(
			<TwoFactorSetupPanel
				qrCodeDataUrl="data:image/png;base64,AAAA"
				secret="ABCDEFGHIJKLMNOP"
				errorMessage={null}
				onEnable={onEnable}
			/>,
		);
		expect(
			screen.getByRole("img", { name: "認証アプリで読み取る QR コード" }),
		).toHaveAttribute("src", "data:image/png;base64,AAAA");
		expect(screen.getByText("ABCDEFGHIJKLMNOP")).toBeInTheDocument();
		fireEvent.change(screen.getByLabelText("認証コード"), {
			target: { value: "123456" },
		});
		fireEvent.click(screen.getByRole("button", { name: "有効にする" }));
		expect(onEnable).toHaveBeenCalledWith("123456");
	});

	it("shows the error message when enabling fails", () => {
		render(
			<TwoFactorSetupPanel
				qrCodeDataUrl={null}
				secret={null}
				errorMessage="認証コードが正しくありません"
				onEnable={vi.fn()}
			/>,
		);
		expect(
			screen.getByText("認証コードが正しくありません"),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("img", { name: "認証アプリで読み取る QR コード" }),
		).not.toBeInTheDocument();
	});
});
