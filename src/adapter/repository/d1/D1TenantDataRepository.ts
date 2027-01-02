import {
	TENANT_LINKED_TABLES,
	TENANT_OWNED_TABLES,
	TENANT_STORED_OBJECT_COLUMNS,
} from "../../../domain/entity/TenantDataTable";
import type {
	TenantDataRepository,
	TenantDataRow,
} from "../../../domain/usecase/adapter-interface/repository/TenantDataRepository";
import {
	chunkValues,
	D1_IN_LIST_VALUES_PER_STATEMENT,
	type D1RepositoryDatabase,
	inListPlaceholders,
} from "./D1RepositoryDatabase";

const scopeOf = (table: string): string => {
	const owned = TENANT_OWNED_TABLES.find((entry) => entry.table === table);
	if (owned) return `${owned.ownerColumn} = ?`;
	const linked = TENANT_LINKED_TABLES.find((entry) => entry.table === table);
	if (!linked) throw new Error(`unclassified tenant table: ${table}`);
	return `${linked.link.column} IN (SELECT ${linked.link.parentColumn} FROM ${linked.link.parentTable} WHERE ${scopeOf(linked.link.parentTable)})`;
};

export class D1TenantDataRepository implements TenantDataRepository {
	constructor(private readonly db: D1RepositoryDatabase) {}

	async listRows(tenantId: string, table: string): Promise<TenantDataRow[]> {
		const result = await this.db
			.prepare(`SELECT * FROM ${table} WHERE ${scopeOf(table)}`)
			.bind(tenantId)
			.all<TenantDataRow>();
		return result.results;
	}

	async listObjectKeys(tenantId: string) {
		const keys: string[] = [];
		for (const { table, columns } of TENANT_STORED_OBJECT_COLUMNS) {
			const result = await this.db
				.prepare(
					`SELECT ${columns.join(", ")} FROM ${table} WHERE ${scopeOf(table)}`,
				)
				.bind(tenantId)
				.all<Record<string, unknown>>();
			for (const row of result.results)
				for (const column of columns) {
					const value = row[column];
					if (typeof value === "string") keys.push(value);
				}
		}
		return keys;
	}

	async listUnfinishedRecordingUploads(tenantId: string) {
		const result = await this.db
			.prepare(
				`SELECT object_key, upload_id FROM meeting_recording_uploads WHERE completed = 0 AND ${scopeOf("meeting_recording_uploads")}`,
			)
			.bind(tenantId)
			.all<{ object_key: string; upload_id: string }>();
		return result.results.map((row) => ({
			objectKey: row.object_key,
			uploadId: row.upload_id,
		}));
	}

	async listUserEmails(tenantId: string): Promise<string[]> {
		const result = await this.db
			.prepare(
				"SELECT DISTINCT lower(email) AS email FROM users WHERE tenant_id = ?",
			)
			.bind(tenantId)
			.all<{ email: string }>();
		return result.results.map((row) => row.email);
	}

	async listUserEmailsOfOtherTenants(tenantId: string, emails: string[]) {
		const found: string[] = [];
		for (const chunk of chunkValues(
			emails.map((email) => email.toLowerCase()),
			D1_IN_LIST_VALUES_PER_STATEMENT,
		)) {
			const result = await this.db
				.prepare(
					`SELECT DISTINCT lower(email) AS email FROM users WHERE tenant_id <> ? AND lower(email) IN (${inListPlaceholders(chunk.length)})`,
				)
				.bind(tenantId, ...chunk)
				.all<{ email: string }>();
			found.push(...result.results.map((row) => row.email));
		}
		return [...new Set(found)];
	}

	async deleteAllRows(tenantId: string) {
		const contractLast = [
			...TENANT_LINKED_TABLES.map((entry) => entry.table),
			...TENANT_OWNED_TABLES.map((entry) => entry.table).filter(
				(table) => table !== "tenants" && table !== "tenant_contracts",
			),
			"tenants",
			"tenant_contracts",
		];
		for (const table of contractLast)
			await this.db
				.prepare(`DELETE FROM ${table} WHERE ${scopeOf(table)}`)
				.bind(tenantId)
				.run();
	}
}
