import AuditLogPanel from "./AuditLogPanel";

import { paidSignUpOnStory } from "../../../app-shell/adapter/repository/AuthConfigProvider";
const rows = [
	{
		id: "log-1",
		occurredAtText: "12/27 10:14",
		userName: "青山花子",
		actionLabel: "データをエクスポート",
		targetLabel: "架空商事株式会社",
	},
	{
		id: "log-2",
		occurredAtText: "12/26 15:02",
		userName: "青山花子",
		actionLabel: "ロールを更新",
		targetLabel: "議事録閲覧者",
	},
	{
		id: "log-3",
		occurredAtText: "12/25 09:31",
		userName: "青山花子",
		actionLabel: "SSO を設定",
		targetLabel: "SAML 2.0",
	},
	{
		id: "log-4",
		occurredAtText: "12/24 17:50",
		userName: "システム",
		actionLabel: "契約更新",
		targetLabel: "月額プラン",
	},
];

const meta = {
	decorators: [paidSignUpOnStory],
	component: AuditLogPanel,
	args: {
		status: "ready" as const,
		period: "30d" as const,
		userId: "",
		users: [{ id: "user-1", name: "青山花子" }],
		rows,
		hasMore: false,
		onChangePeriod: () => undefined,
		onChangeUser: () => undefined,
		onLoadMore: () => undefined,
	},
};
export default meta;
export const Ready = {};
export const WithMorePages = { args: { hasMore: true } };
export const Empty = { args: { rows: [] } };
export const Loading = { args: { status: "loading" as const, rows: [] } };
export const LoadFailed = { args: { status: "failed" as const, rows: [] } };
export const Forbidden = { args: { status: "forbidden" as const, rows: [] } };
