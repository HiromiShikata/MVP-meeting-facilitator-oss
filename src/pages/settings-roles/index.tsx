import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "../../components/ui";
import RoleListTable from "./adapter/presentation/RoleListTable";
import RoleCreateForm from "./adapter/presentation/RoleCreateForm";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
import { PERMISSION_KEYS } from "../../domain/entity/Permission";
type Role = {
	id: string;
	name: string;
	permissions: string[];
	fixed?: "owner" | "superAdmin" | null;
	memberCount?: number;
};
export type SettingsRolesPageProps = { tenantSlug: string };
export default function SettingsRolesPage({
	tenantSlug,
}: SettingsRolesPageProps) {
	const [roles, setRoles] = useState<Role[]>([]);
	const [open, setOpen] = useState(false);
	useEffect(() => {
		facilitatorApiClient<{ roles: Role[] }>("/roles").then((d) =>
			setRoles(d.roles || []),
		);
	}, []);
	return (
		<>
			<div className="page-heading">
				<h1>ロール</h1>
				<button type="button" onClick={() => setOpen(true)}>
					ロールを追加
				</button>
			</div>
			<RoleListTable
				tenantSlug={tenantSlug}
				roles={roles.map((r) => ({
					id: r.id,
					name: r.name,
					permissionCount:
						r.fixed === "superAdmin" || r.name === "SuperAdmin"
							? PERMISSION_KEYS.length
							: r.permissions.length,
					memberCount: r.memberCount,
				}))}
				onSelect={(id) => {
					location.href = `/${tenantSlug}/settings/roles/${id}`;
				}}
			/>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent>
					<DialogTitle>ロールを追加</DialogTitle>
					<RoleCreateForm
						onSubmit={async (value) => {
							const data = await facilitatorApiClient<{ role: { id: string } }>(
								"/roles",
								{
									method: "POST",
									headers: { "content-type": "application/json" },
									body: JSON.stringify({ ...value, permissions: [] }),
								},
							);
							location.href = `/${tenantSlug}/settings/roles/${data.role.id}`;
						}}
					/>
				</DialogContent>
			</Dialog>
		</>
	);
}
