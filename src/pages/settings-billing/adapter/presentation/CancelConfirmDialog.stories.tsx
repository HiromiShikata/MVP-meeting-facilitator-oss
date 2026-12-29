import CancelConfirmDialog from "./CancelConfirmDialog";

const meta = { component: CancelConfirmDialog };
export default meta;
export const Open = {
	args: {
		open: true,
		periodEndLabel: "2026年12月31日",
		onConfirm: () => undefined,
		onBack: () => undefined,
	},
};
