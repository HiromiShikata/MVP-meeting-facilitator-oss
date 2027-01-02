import {
	type TenantDataExport,
	tenantDataExportExpiresAtIso,
} from "../entity/TenantDataExport";
import { exportedTenantTables } from "../entity/TenantDataTable";
import type { Clock, ObjectStorage } from "./adapter-interface/repository";
import type { TenantDataExportRepository } from "./adapter-interface/repository/TenantDataExportRepository";
import type {
	TenantDataRepository,
	TenantDataRow,
} from "./adapter-interface/repository/TenantDataRepository";

const withoutColumns = (row: TenantDataRow, columns: string[]) =>
	Object.fromEntries(
		Object.entries(row).filter(([key]) => !columns.includes(key)),
	);

export async function TenantDataExportRequest(
	deps: {
		tenantData: TenantDataRepository;
		dataExports: TenantDataExportRepository;
		objectStorage: ObjectStorage;
		clock: Clock;
		newId: () => string;
	},
	input: { tenantId: string; requestedByUserId: string },
): Promise<TenantDataExport> {
	const requestedAtIso = deps.clock.nowIso();
	const id = deps.newId();
	const pending: TenantDataExport = {
		id,
		tenantId: input.tenantId,
		requestedByUserId: input.requestedByUserId,
		status: "failed",
		objectKey: null,
		requestedAtIso,
		expiresAtIso: null,
	};
	try {
		const tables: Record<string, TenantDataRow[]> = {};
		for (const entry of exportedTenantTables())
			tables[entry.table] = (
				await deps.tenantData.listRows(input.tenantId, entry.table)
			).map((row) => withoutColumns(row, entry.exportExcludedColumns));
		const storedObjectKeys = await deps.tenantData.listObjectKeys(
			input.tenantId,
		);
		const files = storedObjectKeys.map((key, index) => ({ index, key }));
		const bytes = new TextEncoder().encode(
			JSON.stringify({
				tenantId: input.tenantId,
				requestedAtIso,
				tables,
				files,
			}),
		);
		const objectKey = `tenant-exports/${input.tenantId}/${id}.json`;
		await deps.objectStorage.put(objectKey, bytes.buffer, "application/json");
		const ready: TenantDataExport = {
			...pending,
			status: "ready",
			objectKey,
			expiresAtIso: tenantDataExportExpiresAtIso(requestedAtIso),
		};
		await deps.dataExports.save(ready);
		return ready;
	} catch (error) {
		await deps.dataExports.save(pending);
		throw error;
	}
}
