import { usePaidSignUpEnabled } from "../../../../components/ui/paidSignUpFlag";
export default function UserListTable({
	rows,
	onSelect,
	tenantSlug,
}: {
	rows: {
		id: string;
		name: string;
		email: string;
		organizationName: string;
		roleNames: string[];
		status: string;
	}[];
	onSelect: (id: string) => void;
	tenantSlug?: string;
}) {
	const paidSignUpEnabled = usePaidSignUpEnabled();
	return paidSignUpEnabled && rows.length === 0 ? (
		<p>ユーザーはありません</p>
	) : (
		<table className="ui-table responsive-table user-list-table">
			<thead>
				<tr>
					<th>氏名</th>
					<th>メール</th>
					<th>所属</th>
					<th>ロール</th>
					<th>状態</th>
				</tr>
			</thead>
			<tbody>
				{rows.map((row) => (
					<tr key={row.id}>
						<td data-label="氏名">
							<a
								href={`${paidSignUpEnabled && tenantSlug ? `/${tenantSlug}` : ""}/settings/users/${row.id}`}
								onClick={(event) => {
									event.preventDefault();
									onSelect(row.id);
								}}
							>
								{row.name}
							</a>
						</td>
						<td data-label="メール">{row.email}</td>
						<td data-label="所属">{row.organizationName}</td>
						<td data-label="ロール">{row.roleNames.join(" / ")}</td>
						<td data-label="状態">
							{row.status === "active" ? "—" : "停止中"}
						</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}
