import PricingStatusCard from "./PricingStatusCard";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const meta = {
	decorators: [paidSignUpOnStory],
	component: PricingStatusCard,
};
export default meta;
export const Loading = {
	args: { message: "", isError: false, isLoading: true },
};
export const NotOpen = {
	args: { message: "お申込みは受け付けていません", isError: false },
};
export const Failed = {
	args: { message: "料金を読み込めませんでした（HTTP 500）", isError: true },
};
