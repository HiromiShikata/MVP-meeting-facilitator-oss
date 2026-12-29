import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import BillingContractPanel from "./BillingContractPanel";

describe("BillingContractPanel receipt copy", () => {
	it("explains that receipts and card changes open on Stripe's page", () => {
		render(
			<BillingContractPanel
				contract={{
					status: "active",
					planId: "plan-standard",
					currentPeriodStartIso: "2026-12-01T00:00:00Z",
					currentPeriodEndIso: "2026-12-31T14:59:59.999Z",
					cancelRequestedAtIso: null,
					deletionScheduledAtIso: null,
					includedMeetingMinutes: 1800,
					monthlyAmountIncludingTaxYen: 33000,
					monthlyAmountExcludingTaxYen: 30000,
					usedMeetingMinutes: 1224,
					remainingMeetingMinutes: 576,
				}}
				payments={[]}
				dataExportHref="/kakuu/settings/data-export"
				onCancel={vi.fn()}
				onWithdrawCancel={vi.fn()}
				onOpenPortal={vi.fn()}
				onStartCheckout={vi.fn()}
			/>,
		);

		expect(
			screen.queryByText("Stripe customer portal"),
		).not.toBeInTheDocument();
		expect(
			screen.getByText(/領収書.*カード.*Stripe.*ページ/),
		).toBeInTheDocument();
	});
});
