export const TENANT_DATA_EXPORT_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
export type TenantDataExport = {
	id: string;
	tenantId: string;
	requestedByUserId: string;
	status: "ready" | "failed";
	objectKey: string | null;
	requestedAtIso: string;
	expiresAtIso: string | null;
};
export const tenantDataExportExpiresAtIso = (requestedAtIso: string) =>
	new Date(
		Date.parse(requestedAtIso) + TENANT_DATA_EXPORT_LIFETIME_MS,
	).toISOString();
export const isTenantDataExportDownloadable = (
	dataExport: TenantDataExport,
	nowIso: string,
) =>
	dataExport.status === "ready" &&
	dataExport.objectKey !== null &&
	dataExport.expiresAtIso !== null &&
	Date.parse(nowIso) < Date.parse(dataExport.expiresAtIso);
