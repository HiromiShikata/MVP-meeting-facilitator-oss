import BillingConfirmationPanel from "./BillingConfirmationPanel";

const meta = { component: BillingConfirmationPanel };
export default meta;
export const Polling = {
	args: {
		phase: "polling",
		onRecheck: () => undefined,
		onOpenPortal: () => undefined,
	},
};
export const TimedOut = {
	args: {
		phase: "timed-out",
		onRecheck: () => undefined,
		onOpenPortal: () => undefined,
	},
};
export const TimedOutWithPortal = {
	args: {
		phase: "timed-out",
		portalAvailable: true,
		onRecheck: () => undefined,
		onOpenPortal: () => undefined,
	},
};
