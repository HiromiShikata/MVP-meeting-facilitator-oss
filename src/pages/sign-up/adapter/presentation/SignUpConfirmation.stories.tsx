import SignUpConfirmation from "./SignUpConfirmation";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const meta = {
	decorators: [paidSignUpOnStory],
	component: SignUpConfirmation,
};
export default meta;

const plan = {
	id: "plan-standard",
	monthlyAmountIncludingTaxYen: 1100,
	monthlyAmountExcludingTaxYen: 1000,
	taxAmountYen: 100,
	includedMeetingMinutes: 1800,
};

const documents = [
	{
		label: "利用規約",
		path: "/terms",
		effectiveFromIso: "2027-01-01T00:00:00.000Z",
	},
	{
		label: "プライバシーポリシー",
		path: "/privacy",
		effectiveFromIso: "2027-01-01T00:00:00.000Z",
	},
	{
		label: "特定商取引法に基づく表示",
		path: "/legal/commercial-transactions",
		effectiveFromIso: "2027-01-01T00:00:00.000Z",
	},
];

const base = {
	plan,
	documents,
	loadFailed: false,
	onRetryLoad: () => undefined,
	consented: false,
	onConsentChange: () => undefined,
	payErrorMessage: null,
	tenantRefused: false,
	busy: false,
	onPay: () => undefined,
};

export const Default = { args: base };

export const Consented = { args: { ...base, consented: true } };

export const Loading = {
	args: { ...base, plan: null, documents: null },
};

export const LoadFailed = {
	args: { ...base, plan: null, documents: null, loadFailed: true },
};

export const PayFailed = {
	args: {
		...base,
		consented: true,
		payErrorMessage: "決済画面を開けませんでした。もう一度押してください",
		tenantRefused: false,
	},
};

export const TenantRefused = {
	args: {
		...base,
		consented: true,
		payErrorMessage: "このURLはすでに使われています。入力し直してください",
		tenantRefused: true,
	},
};
