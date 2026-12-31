import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
	BillingContract,
	BillingContractStatus,
} from "../../domain/BillingView";
import BillingContractPanel from "./BillingContractPanel";

const contract = (
	status: BillingContractStatus,
	cancelRequestedAtIso: string | null,
): BillingContract => ({
	status,
	planId: "plan-standard",
	currentPeriodStartIso: "2026-12-01T00:00:00Z",
	currentPeriodEndIso: "2026-12-31T14:59:59.999Z",
	cancelRequestedAtIso,
	deletionScheduledAtIso: null,
	includedMeetingMinutes: 1800,
	monthlyAmountIncludingTaxYen: 1100,
	monthlyAmountExcludingTaxYen: 1000,
	usedMeetingMinutes: 0,
	remainingMeetingMinutes: 1800,
});

const failedPayment = [
	{
		stripeInvoiceId: "in_failed",
		result: "failed" as const,
		amountIncludingTaxYen: 1100,
		occurredAtIso: "2026-12-20T00:00:00Z",
	},
];

const renderPanel = (
	billing: BillingContract,
	payments: typeof failedPayment | [] = [],
) =>
	render(
		<BillingContractPanel
			contract={billing}
			payments={payments}
			dataExportHref="/kakuu/settings/data-export"
			onCancel={vi.fn()}
			onWithdrawCancel={vi.fn()}
			onOpenPortal={vi.fn()}
			onStartCheckout={vi.fn()}
		/>,
	);

describe("BillingContractPanel cancel actions by contract state", () => {
	it("paymentFailed without a cancel request shows only the cancel action (B1)", () => {
		renderPanel(contract("paymentFailed", null), failedPayment);
		expect(
			screen.getByRole("button", { name: "解約する" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "解約を取り消す" }),
		).not.toBeInTheDocument();
	});

	it("paymentFailed with a cancel request shows only the withdraw action (B2)", () => {
		renderPanel(
			contract("paymentFailed", "2026-12-10T00:00:00Z"),
			failedPayment,
		);
		expect(
			screen.getByRole("button", { name: "解約を取り消す" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "解約する" }),
		).not.toBeInTheDocument();
	});

	it("active without a cancel request shows only the cancel action (B3)", () => {
		renderPanel(contract("active", null));
		expect(
			screen.getByRole("button", { name: "解約する" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "解約を取り消す" }),
		).not.toBeInTheDocument();
	});

	it("cancelScheduled shows the withdraw action (B4)", () => {
		renderPanel(contract("cancelScheduled", "2026-12-10T00:00:00Z"));
		expect(
			screen.getByRole("button", { name: "解約を取り消す" }),
		).toBeInTheDocument();
	});

	it("ended shows neither cancel nor withdraw (B5)", () => {
		renderPanel(contract("ended", "2026-12-10T00:00:00Z"));
		expect(
			screen.queryByRole("button", { name: "解約する" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "解約を取り消す" }),
		).not.toBeInTheDocument();
	});
});
