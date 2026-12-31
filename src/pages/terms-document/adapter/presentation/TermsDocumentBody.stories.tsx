import TermsDocumentBody from "./TermsDocumentBody";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const meta = {
	decorators: [paidSignUpOnStory],
	component: TermsDocumentBody,
};
export default meta;
export const Default = {
	args: {
		markdownBody: `## サンプル見出し

これはサンプルの段落です。<b>HTML</b> は文字として表示されます。[サンプルのリンク](https://example.com) と [無効なリンク](javascript:alert(1)) です。

- サンプルの項目 A
- サンプルの項目 B

1. サンプルの手順 1
2. サンプルの手順 2

| 項目 | 内容 |
| --- | --- |
| サンプル | 架空商事株式会社のサンプルの内容です。長い語のサンプルとして averyveryverylongwordwithoutanyspacesforwrappingcheck を含みます。 |
`,
	},
};
