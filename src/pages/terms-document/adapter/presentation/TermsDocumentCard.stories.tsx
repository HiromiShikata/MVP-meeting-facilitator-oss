import TermsDocumentCard from "./TermsDocumentCard";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const meta = {
	decorators: [paidSignUpOnStory],
	component: TermsDocumentCard,
};
export default meta;
export const Default = {
	args: {
		title: "利用規約",
		effectiveFromIso: "2027-01-01T00:00:00+09:00",
		markdownBody: "## サンプル見出し\n\nこれはサンプルの段落です。",
	},
};
