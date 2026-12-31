import TenantAccessStoppedScreen from "./TenantAccessStoppedScreen";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const shared = {
	tenantName: "架空商事株式会社",
	canManageContract: true,
	dataExportHref: "/kakuu/settings/data-export",
	planId: "plan-standard",
	deletionScheduledLabel: null,
	onOpenPortal: () => undefined,
	onStartCheckout: () => undefined,
};

const meta = {
	decorators: [paidSignUpOnStory],
	component: TenantAccessStoppedScreen,
};
export default meta;
export const PaymentFailed = { args: { ...shared, kind: "paymentFailed" } };
export const PaymentFailedWithoutPermission = {
	args: {
		...shared,
		kind: "paymentFailed",
		canManageContract: false,
		planId: null,
	},
};
export const Ended = {
	args: {
		...shared,
		kind: "ended",
		deletionScheduledLabel: "2027年3月31日",
	},
};
export const EndedWithoutPermission = {
	args: {
		...shared,
		kind: "ended",
		canManageContract: false,
		planId: null,
	},
};
