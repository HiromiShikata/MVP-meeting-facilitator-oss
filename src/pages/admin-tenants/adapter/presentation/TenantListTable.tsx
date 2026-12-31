import { usePaidSignUpEnabled } from "../../../../components/ui/paidSignUpFlag";
export default function TenantListTable({
	tenants,
	onSelect,
}: {
	tenants: { slug: string; companyName: string; status: string }[];
	onSelect: (slug: string) => void;
}) {
	const paidSignUpEnabled = usePaidSignUpEnabled();
	return paidSignUpEnabled && tenants.length === 0 ? (
		<p>テナントはありません</p>
	) : (
		<table className="ui-table responsive-table tenant-list-table">
			<thead>
				<tr>
					<th>会社名</th>
					<th>英字名</th>
					<th>状態</th>
				</tr>
			</thead>
			<tbody>
				{tenants.map((tenant) => (
					<tr key={tenant.slug}>
						<td data-label="会社名">
							<a
								href={`/admin/tenants/${tenant.slug}`}
								onClick={(event) => {
									event.preventDefault();
									onSelect(tenant.slug);
								}}
							>
								{tenant.companyName}
							</a>
						</td>
						<td data-label="英字名">
							<a
								href={`/admin/tenants/${tenant.slug}`}
								onClick={(event) => {
									event.preventDefault();
									onSelect(tenant.slug);
								}}
							>
								{tenant.slug}
							</a>
						</td>
						<td data-label="状態">
							{tenant.status === "active" ? "—" : "停止中"}
						</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}
