import {
	Alert,
	Button,
	Card,
	Label,
	PageHeading,
	Select,
	Table,
	LoadingStatus,
} from "../../../../components/ui";
import type { AuditLogPeriod } from "../../domain/auditLogPeriod";
import "./AuditLogPanel.css";

export type AuditLogRowView = {
	id: string;
	occurredAtText: string;
	userName: string;
	actionLabel: string;
	targetLabel: string;
};

export type AuditLogPanelProps = {
	status: "loading" | "ready" | "forbidden" | "failed";
	period: AuditLogPeriod;
	userId: string;
	users: Array<{ id: string; name: string }>;
	rows: AuditLogRowView[];
	hasMore: boolean;
	onChangePeriod: (period: AuditLogPeriod) => void;
	onChangeUser: (userId: string) => void;
	onLoadMore: () => void;
};

const periodOptions: Array<{ value: AuditLogPeriod; label: string }> = [
	{ value: "7d", label: "過去7日" },
	{ value: "30d", label: "過去30日" },
	{ value: "90d", label: "過去90日" },
];

export default function AuditLogPanel({
	status,
	period,
	userId,
	users,
	rows,
	hasMore,
	onChangePeriod,
	onChangeUser,
	onLoadMore,
}: AuditLogPanelProps) {
	const filters = (
		<div className="audit-log-filters">
			<div className="audit-log-filter">
				<Label htmlFor="audit-period">期間</Label>
				<Select
					id="audit-period"
					value={period}
					onChange={(event) =>
						onChangePeriod(event.target.value as AuditLogPeriod)
					}
				>
					{periodOptions.map((option) => (
						<option key={option.value} value={option.value}>
							{option.label}
						</option>
					))}
				</Select>
			</div>
			<div className="audit-log-filter">
				<Label htmlFor="audit-user">利用者</Label>
				<Select
					id="audit-user"
					value={userId}
					onChange={(event) => onChangeUser(event.target.value)}
				>
					<option value="">すべての利用者</option>
					{users.map((user) => (
						<option key={user.id} value={user.id}>
							{user.name}
						</option>
					))}
				</Select>
			</div>
		</div>
	);

	if (status === "forbidden")
		return (
			<>
				<PageHeading title="監査ログ" />
				<Alert>監査ログを見る権限がありません</Alert>
			</>
		);
	if (status === "failed")
		return (
			<>
				<PageHeading title="監査ログ" />
				<Alert>監査ログを読み込めませんでした</Alert>
			</>
		);
	if (status === "loading")
		return (
			<>
				<PageHeading title="監査ログ" badge={filters} />
				<LoadingStatus />
			</>
		);
	return (
		<>
			<PageHeading title="監査ログ" badge={filters} />
			<Card>
				{rows.length === 0 ? (
					<p>該当する監査ログはありません</p>
				) : (
					<Table className="responsive-table">
						<thead>
							<tr>
								<th>日時</th>
								<th>利用者</th>
								<th>操作</th>
								<th>対象</th>
							</tr>
						</thead>
						<tbody>
							{rows.map((row) => (
								<tr key={row.id}>
									<td data-label="日時">{row.occurredAtText}</td>
									<td data-label="利用者">{row.userName}</td>
									<td data-label="操作">{row.actionLabel}</td>
									<td data-label="対象">{row.targetLabel}</td>
								</tr>
							))}
						</tbody>
					</Table>
				)}
				{hasMore && (
					<Button type="button" variant="secondary" onClick={onLoadMore}>
						続きを読む
					</Button>
				)}
			</Card>
		</>
	);
}
