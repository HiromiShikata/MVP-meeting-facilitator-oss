import { Badge, PageHeading } from "./index";

const meta = { component: PageHeading };
export default meta;
export const WithBadge = {
	args: {
		title: "契約と支払い",
		badge: <Badge tone="success">契約中</Badge>,
	},
};
export const TitleOnly = { args: { title: "監査ログ" } };
