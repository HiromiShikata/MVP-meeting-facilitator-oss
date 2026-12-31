import TwoFactorStatusSummary from "./TwoFactorStatusSummary";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const meta = {
	decorators: [paidSignUpOnStory],
	component: TwoFactorStatusSummary,
	args: { backupCodesRemaining: 10 },
};
export default meta;
export const Enabled = {};
