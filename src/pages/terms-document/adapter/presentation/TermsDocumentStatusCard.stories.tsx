import TermsDocumentStatusCard from "./TermsDocumentStatusCard";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const meta = {
	decorators: [paidSignUpOnStory],
	component: TermsDocumentStatusCard,
};
export default meta;
export const Loading = {
	args: { title: "利用規約", message: "", isError: false, isLoading: true },
};
export const NotPublished = {
	args: {
		title: "利用規約",
		message: "この文書はまだ公開されていません",
		isError: false,
	},
};
export const Failed = {
	args: {
		title: "利用規約",
		message: "読み込めませんでした（HTTP 500）",
		isError: true,
	},
};
