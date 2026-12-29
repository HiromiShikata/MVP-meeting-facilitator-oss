import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BillingContract } from "../../domain/BillingView";
import BillingContractPanel from "./BillingContractPanel";

const contract = (overrides: Partial<BillingContract>): BillingContract => ({
	status: "active",
	planId: "plan-standard",
	currentPeriodStartIso: "2026-12-01T00:00:00Z",
	currentPeriodEndIso: "2026-12-31T14:59:59.999Z",
	cancelRequestedAtIso: null,
	deletionScheduledAtIso: null,
	includedMeetingMinutes: 1800,
	monthlyAmountIncludingTaxYen: 1100,
	monthlyAmountExcludingTaxYen: 1000,
	usedMeetingMinutes: 1224,
	remainingMeetingMinutes: 576,
	...overrides,
});

const handlers = () => ({
	onCancel: vi.fn(),
	onWithdrawCancel: vi.fn(),
	onOpenPortal: vi.fn(),
	onStartCheckout: vi.fn(),
	dataExportHref: "/kakuu/settings/data-export",
});

describe("BillingContractPanel", () => {
	it("active shows usage, next renewal and the cancel action", () => {
		const h = handlers();
		render(
			<BillingContractPanel contract={contract({})} payments={[]} {...h} />,
		);
		expect(screen.getByText("契約中")).toBeInTheDocument();
		expect(screen.getByText("20.4 / 30 時間")).toBeInTheDocument();
		expect(screen.getByText("残り 9.6 時間")).toBeInTheDocument();
		expect(screen.getByText("2027年1月1日")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "解約する" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "解約を取り消す" }),
		).not.toBeInTheDocument();
	});

	it("cancelScheduled shows the end date and the withdraw action", () => {
		const h = handlers();
		render(
			<BillingContractPanel
				contract={contract({
					status: "cancelScheduled",
					cancelRequestedAtIso: "2026-12-10T00:00:00Z",
					deletionScheduledAtIso: "2027-03-31T14:59:59.999Z",
				})}
				payments={[]}
				{...h}
			/>,
		);
		expect(screen.getByText("期間末で終了予定")).toBeInTheDocument();
		expect(screen.getByText("2026年12月31日")).toBeInTheDocument();
		expect(screen.getByText("2027年3月31日")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "解約を取り消す" }));
		expect(h.onWithdrawCancel).toHaveBeenCalledTimes(1);
	});

	it("paymentFailed shows the failed payment date and the portal action", () => {
		const h = handlers();
		render(
			<BillingContractPanel
				contract={contract({ status: "paymentFailed" })}
				payments={[
					{
						stripeInvoiceId: "in_1",
						result: "failed",
						amountIncludingTaxYen: 1100,
						occurredAtIso: "2027-01-02T01:00:00Z",
					},
				]}
				{...h}
			/>,
		);
		expect(screen.getByText("支払いの失敗")).toBeInTheDocument();
		expect(screen.getByText(/2027年1月2日/)).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "支払い方法・領収書" }));
		expect(h.onOpenPortal).toHaveBeenCalledTimes(1);
	});

	it("awaitingPayment offers checkout for the contract plan", () => {
		const h = handlers();
		render(
			<BillingContractPanel
				contract={contract({ status: "awaitingPayment" })}
				payments={[]}
				{...h}
			/>,
		);
		expect(screen.getByText("支払いの待ち")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Stripe で支払う" }));
		expect(h.onStartCheckout).toHaveBeenCalledWith("plan-standard");
	});

	it("without a contract shows the no-contract message and no actions", () => {
		const h = handlers();
		render(<BillingContractPanel contract={null} payments={[]} {...h} />);
		expect(screen.getByText("契約はありません")).toBeInTheDocument();
		expect(screen.queryByRole("button")).not.toBeInTheDocument();
	});
});
