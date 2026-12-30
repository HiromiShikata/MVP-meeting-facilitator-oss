import { useEffect, useState } from "react";
import AuditLogPanel, {
	type AuditLogRowView,
} from "./adapter/presentation/AuditLogPanel";
import {
	listAuditLogs,
	listUsersForAuditFilter,
	type AuditLogItem,
} from "./adapter/repository/auditLogApi";
import { auditActionLabel, auditTargetTypeLabel } from "./domain/auditLogLabel";
import {
	auditLogPeriodStartIso,
	type AuditLogPeriod,
} from "./domain/auditLogPeriod";
import { useDocumentTitle } from "../useDocumentTitle";

export type SettingsAuditLogPageProps = Record<string, never>;

type PanelStatus = "loading" | "ready" | "forbidden" | "failed";

const occurredAtFormatter = new Intl.DateTimeFormat("ja-JP", {
	timeZone: "Asia/Tokyo",
	month: "2-digit",
	day: "2-digit",
	hour: "2-digit",
	minute: "2-digit",
});

const toRowView = (
	item: AuditLogItem,
	userNames: Map<string, string>,
): AuditLogRowView => ({
	id: item.id,
	occurredAtText: occurredAtFormatter.format(new Date(item.occurredAtIso)),
	userName:
		item.userId === null
			? "システム"
			: (userNames.get(item.userId) ?? "不明な利用者"),
	actionLabel: auditActionLabel(item.action),
	targetLabel: auditTargetTypeLabel(item.targetType),
});

export default function SettingsAuditLogPage(
	_props: SettingsAuditLogPageProps,
) {
	useDocumentTitle("監査ログ");
	const [period, setPeriod] = useState<AuditLogPeriod>("30d");
	const [userId, setUserId] = useState("");
	const [users, setUsers] = useState<Array<{ id: string; name: string }>>([]);
	const [items, setItems] = useState<AuditLogItem[]>([]);
	const [nextCursor, setNextCursor] = useState<string | null>(null);
	const [status, setStatus] = useState<PanelStatus>("loading");

	useEffect(() => {
		listUsersForAuditFilter()
			.then((result) => setUsers(result.users))
			.catch(() => setUsers([]));
	}, []);

	useEffect(() => {
		let active = true;
		setStatus("loading");
		listAuditLogs({
			fromIso: auditLogPeriodStartIso({
				period,
				nowIso: new Date().toISOString(),
			}),
			userId: userId === "" ? null : userId,
			cursor: null,
		})
			.then((page) => {
				if (!active) return;
				setItems(page.items);
				setNextCursor(page.nextCursor);
				setStatus("ready");
			})
			.catch((error: unknown) => {
				if (!active) return;
				setStatus(
					error instanceof Error && error.message === "403"
						? "forbidden"
						: "failed",
				);
			});
		return () => {
			active = false;
		};
	}, [period, userId]);

	const userNames = new Map(users.map((user) => [user.id, user.name]));

	return (
		<AuditLogPanel
			status={status}
			period={period}
			userId={userId}
			users={users}
			rows={items.map((item) => toRowView(item, userNames))}
			hasMore={nextCursor !== null}
			onChangePeriod={setPeriod}
			onChangeUser={setUserId}
			onLoadMore={() => {
				if (nextCursor === null) return;
				listAuditLogs({
					fromIso: auditLogPeriodStartIso({
						period,
						nowIso: new Date().toISOString(),
					}),
					userId: userId === "" ? null : userId,
					cursor: nextCursor,
				})
					.then((page) => {
						setItems((current) => [...current, ...page.items]);
						setNextCursor(page.nextCursor);
					})
					.catch(() => setStatus("failed"));
			}}
		/>
	);
}
