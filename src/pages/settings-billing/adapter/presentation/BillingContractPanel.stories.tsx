import type { BillingContract } from "../../domain/BillingView";
import BillingContractPanel from "./BillingContractPanel";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const contract: BillingContract = {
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
};

const shared = {
	dataExportHref: "/kakuu/settings/data-export",
	payments: [],
	onCancel: () => undefined,
	onWithdrawCancel: () => undefined,
	onOpenPortal: () => undefined,
	onStartCheckout: () => undefined,
};

const payment = (result: "succeeded" | "failed") => ({
	stripeInvoiceId: `in_${result}`,
	result,
	amountIncludingTaxYen: 1100,
	occurredAtIso: "2026-12-01T01:00:00Z",
});

const withStatus = (status: BillingContract["status"]) => ({
	...shared,
	contract: { ...contract, status },
});

const meta = {
	decorators: [paidSignUpOnStory],
	component: BillingContractPanel,
};
export default meta;
export const Active = { args: withStatus("active") };
export const ActiveWithHistory = {
	args: { ...withStatus("active"), payments: [payment("succeeded")] },
};
export const CancelScheduled = { args: withStatus("cancelScheduled") };
export const PaymentFailed = {
	args: {
		...withStatus("paymentFailed"),
		contract: {
			...contract,
			status: "paymentFailed",
			cancelRequestedAtIso: "2026-12-10T00:00:00Z",
		},
		payments: [payment("failed")],
	},
};
export const AwaitingPayment = { args: withStatus("awaitingPayment") };
export const Ended = {
	args: {
		...shared,
		contract: {
			...contract,
			status: "ended",
			deletionScheduledAtIso: "2027-03-31T14:59:59.999Z",
		},
	},
};
export const NoContract = { args: { ...shared, contract: null } };
