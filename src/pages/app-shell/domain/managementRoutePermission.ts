import type { PermissionKey } from "../../../domain/entity/Permission";
import type { ShellAppRoute } from "./appRoute";

export type ManagementRouteRefusal = { title: string; message: string };

type ManagementRoute = ManagementRouteRefusal & {
	requiredPermission: PermissionKey;
};

const MANAGEMENT_ROUTES: Partial<
	Record<ShellAppRoute["screen"], ManagementRoute>
> = {
	settingsOrganizations: {
		title: "組織",
		message: "組織を見る権限がありません",
		requiredPermission: "manageOrganizations",
	},
	settingsUsers: {
		title: "ユーザー",
		message: "ユーザーを見る権限がありません",
		requiredPermission: "inviteAndManageUsers",
	},
	settingsUserDetail: {
		title: "ユーザー詳細",
		message: "ユーザーを見る権限がありません",
		requiredPermission: "inviteAndManageUsers",
	},
	settingsRoles: {
		title: "ロール",
		message: "ロールを見る権限がありません",
		requiredPermission: "manageRoles",
	},
	settingsRoleDetail: {
		title: "ロール詳細",
		message: "ロールを見る権限がありません",
		requiredPermission: "manageRoles",
	},
	settingsTenant: {
		title: "テナント設定",
		message: "テナントの設定を見る権限がありません",
		requiredPermission: "manageTenantSettings",
	},
};

export const managementRouteRefusal = (
	screen: ShellAppRoute["screen"],
	permissions: readonly PermissionKey[],
): ManagementRouteRefusal | null => {
	const route = MANAGEMENT_ROUTES[screen];
	if (route === undefined || permissions.includes(route.requiredPermission))
		return null;
	return { title: route.title, message: route.message };
};
