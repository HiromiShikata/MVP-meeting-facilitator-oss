export type Permission = { key: PermissionKey; label: string };
export const PERMISSION_KEYS = [
	"viewMeetingRecords",
	"editMinutes",
	"deleteMeetingRecords",
	"manageFacilitators",
	"manageOrganizationsAndUsers",
	"manageRoles",
	"manageTenantSettings",
] as const;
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
};
