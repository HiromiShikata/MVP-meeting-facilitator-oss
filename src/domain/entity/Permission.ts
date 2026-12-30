export type Permission = { key: PermissionKey; label: string };
export const PERMISSION_KEYS = [
	"viewMeetingRecords",
	"editMinutes",
	"deleteMeetingRecords",
	"manageFacilitators",
	"manageOrganizationsAndUsers",
	"manageRoles",
	"manageTenantSettings",
	"manageContract",
	"exportTenantData",
	"manageIdentityProvider",
	"viewAuditLog",
] as const;
export const PAID_SERVICE_PERMISSION_KEYS = [
	"manageContract",
	"exportTenantData",
	"manageIdentityProvider",
	"viewAuditLog",
] as const satisfies readonly (typeof PERMISSION_KEYS)[number][];

export const isPaidServicePermissionKey = (key: PermissionKey): boolean =>
	(PAID_SERVICE_PERMISSION_KEYS as readonly PermissionKey[]).includes(key);

export type PermissionKey =
	| (typeof PERMISSION_KEYS)[number]
	| "inviteAndManageUsers"
	| "manageOrganizations";
export const PERMISSION_LABELS: Record<
	(typeof PERMISSION_KEYS)[number],
	string
> = {
	viewMeetingRecords: "会議の記録を見る",
	editMinutes: "議事録を直して確定する",
	deleteMeetingRecords: "会議の記録を削除する",
	manageFacilitators: "ファシリテーターを管理する",
	manageOrganizationsAndUsers: "組織とユーザーを管理する",
	manageRoles: "ロールを管理する",
	manageTenantSettings: "テナントの設定を変える",
	manageContract: "契約と支払いを管理する",
	exportTenantData: "テナントのデータをエクスポートする",
	manageIdentityProvider: "SSO を設定する",
	viewAuditLog: "監査ログを見る",
};
