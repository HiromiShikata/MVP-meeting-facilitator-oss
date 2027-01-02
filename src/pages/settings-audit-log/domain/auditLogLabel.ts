import {
	TENANT_AUDIT_ACTIONS,
	TENANT_AUDIT_TARGET_TYPES,
	type TenantAuditAction,
	type TenantAuditTargetType,
} from "../../../domain/entity/TenantAuditLog";

export const AUDIT_ACTION_KEYS = TENANT_AUDIT_ACTIONS;

export type AuditActionKey = TenantAuditAction;

export const AUDIT_TARGET_TYPE_KEYS = TENANT_AUDIT_TARGET_TYPES;

export type AuditTargetTypeKey = TenantAuditTargetType;

const AUDIT_ACTION_LABELS: Record<AuditActionKey, string> = {
	profileUpdate: "プロフィールを更新",
	userCreate: "利用者を作成・招待",
	userImport: "利用者を取り込み",
	userUpdate: "利用者を更新",
	userStatusUpdate: "利用者の状態を更新",
	userGrantsUpdate: "利用者の権限を更新",
	organizationImport: "組織を取り込み",
	roleCreate: "ロールを作成",
	roleUpdate: "ロールを更新",
	roleDelete: "ロールを削除",
	invitationAccept: "招待を承諾",
	tenantSettingsUpdate: "テナント設定を更新",
	identityProviderUpdate: "SSO 設定を更新",
	identityProviderDelete: "SSO 設定を削除",
	meetingFacilitatorUpdate: "会議のファシリテーターを更新",
	meetingMinutesUpdate: "議事録を更新",
	meetingMinutesDraftGenerate: "議事録の下書きを生成",
	meetingRecordsDelete: "会議の記録を削除",
	facilitatorCreate: "ファシリテーターを作成",
	facilitatorUpdate: "ファシリテーターを更新",
	facilitatorImageUpdate: "ファシリテーターの画像を更新",
	facilitatorVoicePreviewCreate: "音声プレビューを作成",
	signIn: "サインイン",
	signInFailed: "サインインに失敗",
	backupCodeUse: "バックアップコードを使用",
	passwordChange: "パスワードを変更",
	passwordReset: "パスワードを再設定",
	twoFactorEnable: "二段階認証を有効化",
	twoFactorDisable: "二段階認証を無効化",
	logout: "ログアウト",
	dataExportRequest: "データをエクスポート",
	dataExportDownload: "エクスポートしたデータをダウンロード",
	contractStart: "契約を開始",
	contractCancel: "契約の解約を予約",
	contractWithdraw: "契約の解約予約を取り消し",
	contractEnd: "契約を終了",
	contractPaymentFailed: "支払いに失敗",
};

const AUDIT_TARGET_TYPE_LABELS: Record<AuditTargetTypeKey, string> = {
	user: "利用者",
	role: "ロール",
	organization: "組織",
	invitation: "招待",
	meeting: "会議",
	facilitator: "ファシリテーター",
	tenant: "テナント",
	session: "セッション",
	dataExport: "データのエクスポート",
	identityProvider: "SSO 設定",
	contract: "契約",
};

export function auditActionLabel(action: AuditActionKey): string {
	return AUDIT_ACTION_LABELS[action];
}

export function auditTargetTypeLabel(targetType: AuditTargetTypeKey): string {
	return AUDIT_TARGET_TYPE_LABELS[targetType];
}
