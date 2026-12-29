import { apiRequest } from "../../../../adapter/repository/http/apiRequest";
import type {
	TenantDataExportFile,
	TenantDataExportItem,
} from "../../domain/TenantDataExportView";

export { dataExportDownloadHref } from "../../domain/TenantDataExportView";

export type TenantDataExportCreated = Omit<
	TenantDataExportItem,
	"requestedByUserId"
>;

export const listDataExports = () =>
	apiRequest<{ items: TenantDataExportItem[] }>("/tenant/data-exports");

export const requestDataExport = () =>
	apiRequest<TenantDataExportCreated>("/tenant/data-exports", {
		method: "POST",
	});

export const listDataExportFiles = (id: string) =>
	apiRequest<{ items: TenantDataExportFile[] }>(
		`/tenant/data-exports/${encodeURIComponent(id)}/files`,
	);
