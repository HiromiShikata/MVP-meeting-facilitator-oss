import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "../../components/ui";
import RoleListTable from "./adapter/presentation/RoleListTable";
import RoleCreateForm from "./adapter/presentation/RoleCreateForm";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
import { rolePermissionOptions } from "../settings-role-detail/domain/rolePermissionOptions";
import { useDocumentTitle } from "../useDocumentTitle";
import { usePaidSignUpEnabled } from "../../components/ui/paidSignUpFlag";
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
	useDocumentTitle("ロール");
	const paidSignUpEnabled = usePaidSignUpEnabled();
	const [roles, setRoles] = useState<Role[]>([]);
	const [open, setOpen] = useState(false);
	const [roleErrorMessage, setRoleErrorMessage] = useState<string | null>(null);
	useEffect(() => {
		facilitatorApiClient<{ roles: Role[] }>("/roles").then((d) =>
			setRoles(d.roles || []),
		);
	}, []);
	return (
		<>
			<div className="page-heading">
				<h1>ロール</h1>
				<button
					type="button"
					onClick={() => {
						setRoleErrorMessage(null);
						setOpen(true);
					}}
				>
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
							? rolePermissionOptions(paidSignUpEnabled).length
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
						errorMessage={roleErrorMessage}
						onSubmit={async (value) => {
							try {
								const data = await facilitatorApiClient<{
									role: { id: string };
								}>("/roles", {
									method: "POST",
									headers: { "content-type": "application/json" },
									body: JSON.stringify({ ...value, permissions: [] }),
								});
								location.href = `/${tenantSlug}/settings/roles/${data.role.id}`;
							} catch (error) {
								if (!paidSignUpEnabled) throw error;
								setRoleErrorMessage(
									error instanceof Error && error.message === "409"
										? "この名前はすでに使われています"
										: "ロールを保存できませんでした",
								);
							}
						}}
					/>
				</DialogContent>
			</Dialog>
		</>
	);
}
