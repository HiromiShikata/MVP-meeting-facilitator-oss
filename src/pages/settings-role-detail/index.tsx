import { useEffect, useState } from "react";
import { Button, LoadingStatus } from "../../components/ui";
import { usePaidSignUpEnabled } from "../../components/ui/paidSignUpFlag";
import RolePermissionCheckboxes from "./adapter/presentation/RolePermissionCheckboxes";
import RoleUserList from "./adapter/presentation/RoleUserList";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
import { rolePermissionOptions } from "./domain/rolePermissionOptions";
import { useDocumentTitle } from "../useDocumentTitle";
type Role = {
	id: string;
	name: string;
	permissions: string[];
	fixed: string | null;
};
export type SettingsRoleDetailPageProps = {
	tenantSlug: string;
	roleId?: string;
};
export default function SettingsRoleDetailPage({
	tenantSlug,
	roleId = "",
}: SettingsRoleDetailPageProps) {
	useDocumentTitle("ロール詳細");
	const paidSignUpEnabled = usePaidSignUpEnabled();
	const [role, setRole] = useState<Role>();
	const [users, setUsers] = useState<{ id: string; name: string }[]>([]);
	useEffect(() => {
		void facilitatorApiClient<{
			role: Role;
			users: { id: string; name: string }[];
		}>(`/roles/${roleId}`).then((detail) => {
			if (detail.role) setRole(detail.role);
			if (detail.users) setUsers(detail.users);
		});
	}, [roleId]);
	if (!role) return <LoadingStatus />;
	const saveButton = (
		<Button
			onClick={async () => {
				await facilitatorApiClient(`/roles/${roleId}`, {
					method: "PUT",
					headers: { "content-type": "application/json" },
					body: JSON.stringify(role),
				});
				location.href = `/${tenantSlug}/settings/roles`;
			}}
		>
			保存
		</Button>
	);
	return (
		<>
			<h1>ロール詳細</h1>
			<h2>{role.name}</h2>
			<RolePermissionCheckboxes
				permissions={rolePermissionOptions(paidSignUpEnabled).map(
					(permission) => ({
						...permission,
						checked:
							role.fixed === "owner" ||
							role.permissions.includes(permission.key),
					}),
				)}
				disabled={role.fixed === "owner"}
				onChange={(key, checked) =>
					setRole({
						...role,
						permissions: checked
							? [...role.permissions, key]
							: role.permissions.filter((value) => value !== key),
					})
				}
			/>
			{paidSignUpEnabled ? (
				<>
					{role.fixed !== "owner" && (
						<div className="actions">{saveButton}</div>
					)}
					<h2>このロールのユーザー</h2>
					<RoleUserList users={users} />
				</>
			) : (
				<>
					<h2>このロールのユーザー</h2>
					<RoleUserList users={users} />
					{role.fixed !== "owner" && saveButton}
				</>
			)}
		</>
	);
}
