import CancelConfirmDialog from "./CancelConfirmDialog";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const meta = {
	decorators: [paidSignUpOnStory],
	component: CancelConfirmDialog,
};
export default meta;
export const Open = {
	args: {
		open: true,
		periodEndLabel: "2026年12月31日",
		onConfirm: () => undefined,
		onBack: () => undefined,
	},
};
