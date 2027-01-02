import AppShellLoadingFrame from "./AppShellLoadingFrame";

import { paidSignUpOnStory } from "../repository/AuthConfigProvider";
const meta = {
	decorators: [paidSignUpOnStory],
	component: AppShellLoadingFrame,
};
export default meta;
export const Default = { args: { productName: "Facilitator" } };
