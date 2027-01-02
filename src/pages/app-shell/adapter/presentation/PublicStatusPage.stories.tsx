import PublicStatusPage from "./PublicStatusPage";

import { paidSignUpOnStory } from "../repository/AuthConfigProvider";
const meta = {
	decorators: [paidSignUpOnStory],
	component: PublicStatusPage,
	args: { productName: "Facilitator" },
};
export default meta;
export const Loading = {
	args: { title: "新規登録", isLoading: true },
};
export const SignUpNotOpen = {
	args: {
		title: "新規登録",
		message: "お申込みは受け付けていません",
		link: { href: "/login", label: "ログインへ" },
	},
};
export const NotFound = {
	args: {
		title: "ページが見つかりません",
		link: { href: "/login", label: "ログインへ" },
	},
};
