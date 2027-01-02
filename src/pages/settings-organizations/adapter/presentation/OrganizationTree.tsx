import { usePaidSignUpEnabled } from "../../../../components/ui/paidSignUpFlag";
export default function OrganizationTree({
	rows,
	showActions = true,
}: {
	rows: { id: string; name: string; memberCount: number; depth: number }[];
	showActions?: boolean;
}) {
	const paidSignUpEnabled = usePaidSignUpEnabled();
	return (
		<>
			{showActions && (
				<div className="actions">
					<button type="button">CSV をアップロード</button>
					<button type="button">CSV をダウンロード</button>
				</div>
			)}
			{paidSignUpEnabled && rows.length === 0 ? (
				<p>組織はありません</p>
			) : (
				<table className="ui-table responsive-table organization-table">
					<thead>
						<tr>
							<th>組織</th>
							<th>所属人数</th>
						</tr>
					</thead>
					<tbody>
						{rows.map((row) => (
							<tr key={row.id}>
								<td data-label="組織" style={{ paddingLeft: row.depth * 20 }}>
									{row.depth > 0 ? (
										<span>└ {row.name}</span>
									) : (
										<span>└ {row.name}</span>
									)}
								</td>
								<td data-label="所属人数">{row.memberCount}</td>
							</tr>
						))}
					</tbody>
				</table>
			)}
		</>
	);
}
