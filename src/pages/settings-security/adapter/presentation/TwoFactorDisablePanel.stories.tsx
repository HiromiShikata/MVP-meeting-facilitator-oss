import TwoFactorDisablePanel from "./TwoFactorDisablePanel";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const meta = {
	decorators: [paidSignUpOnStory],
	component: TwoFactorDisablePanel,
	args: { errorMessage: null, onDisable: () => undefined },
};
export default meta;
export const Default = {};
export const WithError = {
	args: { errorMessage: "パスワードか認証コードが正しくありません" },
};
