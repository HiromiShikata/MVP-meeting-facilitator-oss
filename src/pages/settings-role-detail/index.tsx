import { useEffect, useState } from "react";
import { Button } from "../../components/ui";
import RolePermissionCheckboxes from "./adapter/presentation/RolePermissionCheckboxes";
import RoleUserList from "./adapter/presentation/RoleUserList";
import { facilitatorApiClient } from "../../adapter/repository/http/facilitatorApiClient";
type Role = {
	id: string;
	name: string;
	permissions: string[];
	fixed: string | null;
};
const permissions = [
	["viewMeetingRecords", "会議の記録を見る"],
	["editMinutes", "議事録を直して確定する"],
	["deleteMeetingRecords", "会議の記録を削除する"],
	["manageFacilitators", "ファシリテーターを管理する"],
	["manageOrganizationsAndUsers", "組織とユーザーを管理する"],
	["manageRoles", "ロールを管理する"],
	["manageTenantSettings", "テナントの設定を変える"],
].map(([key, label]) => ({ key, label, checked: false }));
export type SettingsRoleDetailPageProps = {
	tenantSlug: string;
	roleId?: string;
};
export default function SettingsRoleDetailPage({
	tenantSlug,
	roleId = "",
}: SettingsRoleDetailPageProps) {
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
	if (!role) return <p>読み込み中</p>;
	return (
		<>
			<h1>ロール詳細</h1>
			<h2>{role.name}</h2>
			<RolePermissionCheckboxes
				permissions={permissions.map((permission) => ({
					...permission,
					checked:
						role.fixed === "owner" || role.permissions.includes(permission.key),
				}))}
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
			<h2>このロールのユーザー</h2>
			<RoleUserList users={users} />
			{role.fixed !== "owner" && (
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
			)}
		</>
	);
}
