export const TENANT_AUDIT_TARGET_TYPES = [
	"user",
	"role",
	"organization",
	"invitation",
	"meeting",
	"facilitator",
	"tenant",
	"session",
	"dataExport",
	"identityProvider",
	"contract",
] as const;
export type TenantAuditTargetType = (typeof TENANT_AUDIT_TARGET_TYPES)[number];
export const TENANT_AUDIT_ACTIONS = [
	"profileUpdate",
	"userCreate",
	"userImport",
	"userUpdate",
	"userStatusUpdate",
	"userGrantsUpdate",
	"organizationImport",
	"roleCreate",
	"roleUpdate",
	"roleDelete",
	"invitationAccept",
	"tenantSettingsUpdate",
	"identityProviderUpdate",
	"identityProviderDelete",
	"meetingFacilitatorUpdate",
	"meetingMinutesUpdate",
	"meetingMinutesDraftGenerate",
	"meetingRecordsDelete",
	"facilitatorCreate",
	"facilitatorUpdate",
	"facilitatorImageUpdate",
	"facilitatorVoicePreviewCreate",
	"signIn",
	"signInFailed",
	"backupCodeUse",
	"passwordChange",
	"passwordReset",
	"twoFactorEnable",
	"twoFactorDisable",
	"logout",
	"dataExportRequest",
	"dataExportDownload",
	"contractStart",
	"contractCancel",
	"contractWithdraw",
	"contractEnd",
	"contractPaymentFailed",
] as const;
export type TenantAuditAction = (typeof TENANT_AUDIT_ACTIONS)[number];
export type TenantAuditLog = {
	id: string;
	tenantId: string;
	userId: string | null;
	action: TenantAuditAction;
	targetType: TenantAuditTargetType;
	targetId: string | null;
	occurredAtIso: string;
	clientIp: string | null;
};
