export type TenantOwnedTable = {
	table: string;
	ownerColumn: "tenant_id" | "id";
	exported: boolean;
	exportExcludedColumns: string[];
	reason?: string;
};
export type TenantLinkedTable = {
	table: string;
	link: { column: string; parentTable: string; parentColumn: string };
	exported: boolean;
	exportExcludedColumns: string[];
	reason?: string;
};
export const TENANT_OWNED_TABLES: TenantOwnedTable[] = [
	{
		table: "tenants",
		ownerColumn: "id",
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "organizations",
		ownerColumn: "tenant_id",
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "users",
		ownerColumn: "tenant_id",
		exported: true,
		exportExcludedColumns: ["password_hash"],
	},
	{
		table: "roles",
		ownerColumn: "tenant_id",
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "user_roles",
		ownerColumn: "tenant_id",
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "invitations",
		ownerColumn: "tenant_id",
		exported: true,
		exportExcludedColumns: ["token_hash"],
	},
	{
		table: "user_role_grants",
		ownerColumn: "tenant_id",
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "sessions",
		ownerColumn: "tenant_id",
		exported: false,
		exportExcludedColumns: [],
		reason: "session tokens, hashed; secret",
	},
	{
		table: "meetings",
		ownerColumn: "tenant_id",
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "meeting_facilitators",
		ownerColumn: "tenant_id",
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "tenant_audit_logs",
		ownerColumn: "tenant_id",
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "tenant_data_exports",
		ownerColumn: "tenant_id",
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "tenant_checkout_sessions",
		ownerColumn: "tenant_id",
		exported: false,
		exportExcludedColumns: [],
		reason: "Stripe checkout bookkeeping; not user data",
	},
	{
		table: "tenant_contracts",
		ownerColumn: "tenant_id",
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "tenant_identity_providers",
		ownerColumn: "tenant_id",
		exported: true,
		exportExcludedColumns: ["encrypted_client_secret"],
	},
	{
		table: "tenant_payments",
		ownerColumn: "tenant_id",
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "tenant_stripe_events",
		ownerColumn: "tenant_id",
		exported: false,
		exportExcludedColumns: [],
		reason: "Stripe webhook bookkeeping; not user data",
	},
	{
		table: "tenant_usages",
		ownerColumn: "tenant_id",
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "tenant_meeting_minute_reservations",
		ownerColumn: "tenant_id",
		exported: false,
		exportExcludedColumns: [],
		reason:
			"meeting minutes held for running meetings until usage or failure is recorded; derived from usage and meetings",
	},
	{
		table: "tenant_sign_on_requests",
		ownerColumn: "tenant_id",
		exported: false,
		exportExcludedColumns: [],
		reason:
			"single-use sign-on state with hashed values and an encrypted PKCE verifier; secret",
	},
	{
		table: "used_saml_assertions",
		ownerColumn: "tenant_id",
		exported: false,
		exportExcludedColumns: [],
		reason: "replay record of SAML assertions; not user data",
	},
	{
		table: "user_login_challenges",
		ownerColumn: "tenant_id",
		exported: false,
		exportExcludedColumns: [],
		reason: "login challenge tokens, hashed; secret",
	},
];
export const TENANT_LINKED_TABLES: TenantLinkedTable[] = [
	{
		table: "user_organizations",
		link: { column: "user_id", parentTable: "users", parentColumn: "id" },
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "role_permissions",
		link: { column: "role_id", parentTable: "roles", parentColumn: "id" },
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "user_role_organizations",
		link: {
			column: "user_role_id",
			parentTable: "user_roles",
			parentColumn: "id",
		},
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "meeting_participants",
		link: { column: "meeting_id", parentTable: "meetings", parentColumn: "id" },
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "meeting_consent_answers",
		link: {
			column: "request_id",
			parentTable: "meeting_consent_requests",
			parentColumn: "id",
		},
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "meeting_consent_requests",
		link: { column: "meeting_id", parentTable: "meetings", parentColumn: "id" },
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "meeting_stop_requests",
		link: { column: "meeting_id", parentTable: "meetings", parentColumn: "id" },
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "meeting_recordings",
		link: { column: "meeting_id", parentTable: "meetings", parentColumn: "id" },
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "meeting_recording_uploads",
		link: { column: "meeting_id", parentTable: "meetings", parentColumn: "id" },
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "meeting_transcript_lines",
		link: { column: "meeting_id", parentTable: "meetings", parentColumn: "id" },
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "meeting_minutes_revisions",
		link: { column: "meeting_id", parentTable: "meetings", parentColumn: "id" },
		exported: true,
		exportExcludedColumns: [],
	},
	{
		table: "user_password_resets",
		link: { column: "user_id", parentTable: "users", parentColumn: "id" },
		exported: false,
		exportExcludedColumns: [],
		reason: "password reset codes, hashed; secret",
	},
	{
		table: "user_two_factor_authentications",
		link: { column: "user_id", parentTable: "users", parentColumn: "id" },
		exported: false,
		exportExcludedColumns: [],
		reason: "two-factor secret and backup code hashes; secret",
	},
	{
		table: "user_two_factor_disable_attempts",
		link: { column: "user_id", parentTable: "users", parentColumn: "id" },
		exported: false,
		exportExcludedColumns: [],
		reason: "lockout counter for disabling two-factor; security state",
	},
	{
		table: "user_terms_document_versions",
		link: { column: "user_id", parentTable: "users", parentColumn: "id" },
		exported: true,
		exportExcludedColumns: [],
	},
];
export const TENANT_STORED_OBJECT_COLUMNS: Array<{
	table: string;
	columns: string[];
}> = [
	{ table: "meeting_recordings", columns: ["object_key", "thumbnail_key"] },
	{ table: "meeting_facilitators", columns: ["icon_key", "camera_image_key"] },
	{ table: "tenant_data_exports", columns: ["object_key"] },
];
export const NON_TENANT_TABLES: Array<{
	table: string;
	reason: string;
	purgedBy?: string[];
}> = [
	{
		table: "operator_error_kinds",
		reason: "operator error bookkeeping; no tenant data",
	},
	{
		table: "operator_error_daily_counts",
		reason: "operator error bookkeeping; no tenant data",
	},
	{
		table: "terms_document_versions",
		reason: "published terms documents shared by all tenants",
	},
	{
		table: "user_email_verifications",
		reason:
			"sign-up verification codes keyed by email address; has no tenant column, so the tenant purge deletes the rows of a purged tenant's user emails and the daily run deletes unsigned rows 24 hours after expiry",
		purgedBy: ["TenantDataPurge", "UserEmailVerificationPurge"],
	},
	{
		table: "calendar_sync_state",
		reason:
			"Google Calendar sync token of the shared meeting bot calendar, keyed by calendar id; has no tenant column",
	},
];
export const exportedTenantTables = () => [
	...TENANT_OWNED_TABLES.filter((entry) => entry.exported),
	...TENANT_LINKED_TABLES.filter((entry) => entry.exported),
];
