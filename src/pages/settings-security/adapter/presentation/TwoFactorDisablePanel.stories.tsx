import TwoFactorDisablePanel from "./TwoFactorDisablePanel";

const meta = {
	component: TwoFactorDisablePanel,
	args: { errorMessage: null, onDisable: () => undefined },
};
export default meta;
export const Default = {};
export const WithError = {
	args: { errorMessage: "パスワードか認証コードが正しくありません" },
};
