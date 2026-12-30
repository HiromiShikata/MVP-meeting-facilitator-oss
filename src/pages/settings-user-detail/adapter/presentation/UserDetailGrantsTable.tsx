import { usePaidSignUpEnabled } from "../../../../components/ui/paidSignUpFlag";
import { Button, Table } from "../../../../components/ui";

export default function UserDetailGrantsTable({
	grants,
	onSave,
	onStop,
	onAdd,
	onIncludeChildrenChange,
	hideSuperAdminIncludeChildren = false,
}: {
	grants: {
		roleName: string;
		organizationName: string;
		includeChildren: boolean;
	}[];
	onSave?: () => void | Promise<void>;
	onStop?: () => void;
	onAdd?: () => void;
	onIncludeChildrenChange?: (index: number, checked: boolean) => void;
	hideSuperAdminIncludeChildren?: boolean;
}) {
	const paidSignUpEnabled = usePaidSignUpEnabled();
	return (
		<>
			{paidSignUpEnabled && grants.length === 0 && <p>ロールはありません</p>}
			{!(paidSignUpEnabled && grants.length === 0) && (
				<Table className="responsive-table grants-table">
					<thead>
						<tr>
							<th>ロール</th>
							<th>見られる組織</th>
							<th>配下を含む</th>
						</tr>
					</thead>
					<tbody>
						{[...grants]
							.sort(
								(firstGrant, secondGrant) =>
									Number(secondGrant.roleName === "SuperAdmin") -
									Number(firstGrant.roleName === "SuperAdmin"),
							)
							.map((grant, index) => (
								<tr key={`${grant.roleName}-${index}`}>
									<td data-label="ロール">{grant.roleName}</td>
									<td
										aria-label={grant.organizationName}
										data-label="見られる組織"
									>
										{grant.organizationName
											.split(" / ")
											.map((name, position) => (
												<span key={name}>
													{position > 0 ? " / " : ""}
													<span>{name}</span>
												</span>
											))}
									</td>
									<td data-label="配下を含む">
										{!(
											hideSuperAdminIncludeChildren &&
											grant.roleName === "SuperAdmin"
										) ? (
											<input
												type="checkbox"
												aria-label="配下を含む"
												{...(onIncludeChildrenChange
													? {
															checked: grant.includeChildren,
															onChange: (event) =>
																onIncludeChildrenChange(
																	index,
																	event.target.checked,
																),
														}
													: { defaultChecked: grant.includeChildren })}
											/>
										) : (
											"—"
										)}
									</td>
								</tr>
							))}
					</tbody>
				</Table>
			)}
			<Button type="button" onClick={onAdd}>
				ロールを追加
			</Button>
			<div className="actions">
				<Button
					type="button"
					onClick={(event) => {
						event.preventDefault();
						void onSave?.();
					}}
				>
					保存
				</Button>
				<Button type="button" onClick={onStop}>
					利用を停止
				</Button>
			</div>
		</>
	);
}
