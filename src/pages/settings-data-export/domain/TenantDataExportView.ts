export type TenantDataExportItem = {
	id: string;
	status: "ready" | "failed";
	requestedByUserId: string;
	requestedAtIso: string;
	expiresAtIso: string | null;
};

export type TenantDataExportState = "ready" | "expired" | "failed";

export const dataExportStateOf = (
	item: TenantDataExportItem,
	nowIso: string,
): TenantDataExportState => {
	if (item.status === "failed") return "failed";
	if (
		item.expiresAtIso !== null &&
		Date.parse(nowIso) >= Date.parse(item.expiresAtIso)
	)
		return "expired";
	return "ready";
};

export const dataExportDownloadHref = (id: string) =>
	`/api/tenant/data-exports/${encodeURIComponent(id)}/download`;

export type TenantDataExportFile = {
	index: number;
	name: string;
	sizeBytes: number | null;
};

export type TenantDataExportFileList =
	| { state: "loading" }
	| { state: "loaded"; files: TenantDataExportFile[] }
	| { state: "failed"; message: string };

export const dataExportFileHref = (id: string, index: number) =>
	`/api/tenant/data-exports/${encodeURIComponent(id)}/files/${index}`;

export const fileSizeLabel = (sizeBytes: number) => {
	if (sizeBytes < 1024) return `${sizeBytes} B`;
	if (sizeBytes < 1024 ** 2) return `${(sizeBytes / 1024).toFixed(1)} KB`;
	if (sizeBytes < 1024 ** 3) return `${(sizeBytes / 1024 ** 2).toFixed(1)} MB`;
	return `${(sizeBytes / 1024 ** 3).toFixed(1)} GB`;
};
