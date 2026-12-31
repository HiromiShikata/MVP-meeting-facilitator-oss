import { usePaidSignUpEnabled } from "../../../../components/ui/paidSignUpFlag";
export default function RoleListTable({
	roles,
	tenantSlug,
	onSelect,
}: {
	roles: {
		id: string;
		name: string;
		permissionCount?: number;
		memberCount?: number;
	}[];
	onSelect?: (id: string) => void;
	tenantSlug: string;
}) {
	const paidSignUpEnabled = usePaidSignUpEnabled();
	return paidSignUpEnabled && roles.length === 0 ? (
		<p>ロールはありません</p>
	) : (
		<table className="ui-table responsive-table role-list-table">
			<thead>
				<tr>
					<th>ロール</th>
					<th>権限の数</th>
					<th>人数</th>
				</tr>
			</thead>
			<tbody>
				{[...roles]
					.sort((left, right) =>
						left.name === "Owner"
							? -1
							: right.name === "Owner"
								? 1
								: left.name === "SuperAdmin"
									? 1
									: right.name === "SuperAdmin"
										? -1
										: 0,
					)
					.map((role) => (
						<tr key={role.id}>
							<td data-label="ロール">
								<a
									href={`/${tenantSlug}/settings/roles/${role.id}`}
									onClick={(event) => {
										event.preventDefault();
										onSelect?.(role.id);
									}}
								>
									{role.name}
								</a>
							</td>
							<td data-label="権限の数">{role.permissionCount ?? 0}</td>
							<td data-label="人数">{role.memberCount ?? 0}</td>
						</tr>
					))}
			</tbody>
		</table>
	);
}
