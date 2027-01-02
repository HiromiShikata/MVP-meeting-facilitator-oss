import SsoLoadStatus from "./SsoLoadStatus";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const meta = {
	decorators: [paidSignUpOnStory],
	component: SsoLoadStatus,
};
export default meta;
export const Loading = { args: { status: "loading" } };
export const LoadFailed = { args: { status: "failed" } };
export const Forbidden = { args: { status: "forbidden" } };
