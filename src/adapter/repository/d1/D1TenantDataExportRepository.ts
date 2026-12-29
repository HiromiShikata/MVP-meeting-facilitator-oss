import type { TenantDataExport } from "../../../domain/entity/TenantDataExport";
import type { TenantDataExportRepository } from "../../../domain/usecase/adapter-interface/repository/TenantDataExportRepository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";

type Row = {
	id: string;
	tenant_id: string;
	requested_by_user_id: string;
	status: TenantDataExport["status"];
	object_key: string | null;
	requested_at_iso: string;
	expires_at_iso: string | null;
};

const toExport = (row: Row): TenantDataExport => ({
	id: row.id,
	tenantId: row.tenant_id,
	requestedByUserId: row.requested_by_user_id,
	status: row.status,
	objectKey: row.object_key,
	requestedAtIso: row.requested_at_iso,
	expiresAtIso: row.expires_at_iso,
});

const COLUMNS =
	"id, tenant_id, requested_by_user_id, status, object_key, requested_at_iso, expires_at_iso";

export class D1TenantDataExportRepository
	implements TenantDataExportRepository
{
	constructor(private readonly db: D1RepositoryDatabase) {}

	async save(dataExport: TenantDataExport) {
		await this.db
			.prepare(
				`INSERT INTO tenant_data_exports (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?)
				ON CONFLICT(id) DO UPDATE SET status = excluded.status, object_key = excluded.object_key, expires_at_iso = excluded.expires_at_iso`,
			)
			.bind(
				dataExport.id,
				dataExport.tenantId,
				dataExport.requestedByUserId,
				dataExport.status,
				dataExport.objectKey,
				dataExport.requestedAtIso,
				dataExport.expiresAtIso,
			)
			.run();
	}

	async findById(tenantId: string, id: string) {
		const row = await this.db
			.prepare(
				`SELECT ${COLUMNS} FROM tenant_data_exports WHERE id = ? AND tenant_id = ?`,
			)
			.bind(id, tenantId)
			.first<Row>();
		return row ? toExport(row) : null;
	}

	async listByTenant(tenantId: string) {
		const result = await this.db
			.prepare(
				`SELECT ${COLUMNS} FROM tenant_data_exports WHERE tenant_id = ? ORDER BY requested_at_iso, id`,
			)
			.bind(tenantId)
			.all<Row>();
		return result.results.map(toExport);
	}
}
