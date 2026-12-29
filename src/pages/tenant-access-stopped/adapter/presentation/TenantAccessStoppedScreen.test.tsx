import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TenantAccessStoppedScreen from "./TenantAccessStoppedScreen";

describe("TenantAccessStoppedScreen", () => {
	it("paymentFailed shows the stop and opens the billing portal", () => {
		const onOpenPortal = vi.fn();
		render(
			<TenantAccessStoppedScreen
				kind="paymentFailed"
				tenantName="サンプル株式会社"
				deletionScheduledLabel={null}
				canManageContract
				dataExportHref="/settings/data-export"
				planId="plan-standard"
				onOpenPortal={onOpenPortal}
				onStartCheckout={vi.fn()}
			/>,
		);
		expect(screen.getByText("利用停止中")).toBeInTheDocument();
		expect(screen.getByText("お支払いを確認できません")).toBeInTheDocument();
		expect(screen.getByText("サンプル株式会社")).toBeInTheDocument();
		expect(screen.getByText("参加停止")).toBeInTheDocument();
		expect(screen.getByText("契約終了後90日保持")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "お支払い方法を確認" }));
		expect(onOpenPortal).toHaveBeenCalledTimes(1);
	});

	it("ended shows the retention date and links to export and checkout", () => {
		const onStartCheckout = vi.fn();
		render(
			<TenantAccessStoppedScreen
				kind="ended"
				tenantName="サンプル株式会社"
				deletionScheduledLabel="2027年3月31日"
				canManageContract
				dataExportHref="/settings/data-export"
				planId="plan-standard"
				onOpenPortal={vi.fn()}
				onStartCheckout={onStartCheckout}
			/>,
		);
		expect(screen.getByText("契約期間が終了しました")).toBeInTheDocument();
		expect(screen.getByText("2027年3月31日まで")).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "データをエクスポート" }),
		).toHaveAttribute("href", "/settings/data-export");
		fireEvent.click(screen.getByRole("button", { name: "再契約する" }));
		expect(onStartCheckout).toHaveBeenCalledWith("plan-standard");
	});
});
