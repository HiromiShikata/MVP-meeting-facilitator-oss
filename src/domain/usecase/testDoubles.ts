import type { TenantAuditLog } from "../entity/TenantAuditLog";
import type { TenantDataExport } from "../entity/TenantDataExport";
import { TENANT_STORED_OBJECT_COLUMNS } from "../entity/TenantDataTable";
import type { UserEmailVerification } from "../entity/UserEmailVerification";
import type { Clock, ObjectStorage } from "./adapter-interface/repository";
import type { UserEmailVerificationRepository } from "./adapter-interface/repository/UserEmailVerificationRepository";
import type {
	TenantAuditLogQuery,
	TenantAuditLogRepository,
} from "./adapter-interface/repository/TenantAuditLogRepository";
import type { TenantDataExportRepository } from "./adapter-interface/repository/TenantDataExportRepository";
import type {
	TenantDataRepository,
	TenantDataRow,
} from "./adapter-interface/repository/TenantDataRepository";
import type {
	OperatorErrorOccurrence,
	OperatorErrorStateRepository,
} from "./adapter-interface/repository/OperatorErrorStateRepository";

export class FixedClock implements Clock {
	constructor(private current: string) {}
	nowIso() {
		return this.current;
	}
	set(nowIso: string) {
		this.current = nowIso;
	}
}

export class InMemoryObjectStorage implements ObjectStorage {
	readonly objects = new Map<
		string,
		{ bytes: Uint8Array; contentType: string }
	>();
	readonly getCalls: string[] = [];
	async put(
		key: string,
		body: ArrayBuffer | ReadableStream,
		contentType: string,
	) {
		const bytes =
			body instanceof ArrayBuffer
				? new Uint8Array(body)
				: new Uint8Array(await new Response(body).arrayBuffer());
		this.objects.set(key, { bytes, contentType });
		return { sizeBytes: bytes.byteLength };
	}
	async get(key: string) {
		this.getCalls.push(key);
		const object = this.objects.get(key);
		if (!object) return null;
		return {
			body: new Response(object.bytes.buffer.slice(0) as ArrayBuffer)
				.body as ReadableStream,
			contentType: object.contentType,
			sizeBytes: object.bytes.byteLength,
		};
	}
	readonly failingKeys = new Set<string>();
	readonly multipartUploads = new Map<
		string,
		{ key: string; parts: Map<number, Uint8Array> }
	>();
	async delete(key: string) {
		if (this.failingKeys.has(key)) throw new Error(`delete failed for ${key}`);
		this.objects.delete(key);
	}
	async createMultipartUpload(key: string) {
		const uploadId = `upload-${this.multipartUploads.size + 1}`;
		this.multipartUploads.set(uploadId, { key, parts: new Map() });
		return { uploadId };
	}
	async uploadPart(
		key: string,
		uploadId: string,
		partNumber: number,
		body: ArrayBuffer,
	) {
		const upload = this.multipartUploads.get(uploadId);
		if (!upload || upload.key !== key || partNumber < 1) return null;
		const bytes = new Uint8Array(body);
		upload.parts.set(partNumber, bytes);
		return { etag: `etag-${partNumber}-${bytes.byteLength}` };
	}
	async completeMultipartUpload(
		key: string,
		uploadId: string,
		parts: { partNumber: number; etag: string }[],
	) {
		const upload = this.multipartUploads.get(uploadId);
		if (!upload || upload.key !== key) return null;
		const chunks = parts.map((part) => upload.parts.get(part.partNumber));
		if (chunks.some((chunk) => chunk === undefined)) return null;
		const bytes = new Uint8Array(
			chunks.reduce((total, chunk) => total + (chunk?.byteLength ?? 0), 0),
		);
		let offset = 0;
		for (const chunk of chunks) {
			bytes.set(chunk ?? new Uint8Array(), offset);
			offset += chunk?.byteLength ?? 0;
		}
		this.objects.set(key, { bytes, contentType: "application/octet-stream" });
		this.multipartUploads.delete(uploadId);
		return { sizeBytes: bytes.byteLength };
	}
	async abortMultipartUpload(key: string, uploadId: string) {
		if (this.multipartUploads.get(uploadId)?.key === key)
			this.multipartUploads.delete(uploadId);
	}
}

export class InMemoryTenantAuditLogRepository
	implements TenantAuditLogRepository
{
	readonly logs: TenantAuditLog[] = [];
	async append(log: TenantAuditLog) {
		this.logs.push(log);
	}
	async list(query: TenantAuditLogQuery) {
		const ordered = this.logs
			.filter((log) => log.tenantId === query.tenantId)
			.filter((log) => query.userId === null || log.userId === query.userId)
			.filter(
				(log) => query.fromIso === null || log.occurredAtIso >= query.fromIso,
			)
			.filter((log) => query.toIso === null || log.occurredAtIso <= query.toIso)
			.sort((a, b) =>
				a.occurredAtIso === b.occurredAtIso
					? b.id.localeCompare(a.id)
					: b.occurredAtIso.localeCompare(a.occurredAtIso),
			);
		const cursor = query.afterId
			? ordered.findIndex((log) => log.id === query.afterId)
			: -1;
		const remaining =
			cursor === -1 && query.afterId ? [] : ordered.slice(cursor + 1);
		return remaining.slice(0, query.limit);
	}
}

export class InMemoryTenantDataExportRepository
	implements TenantDataExportRepository
{
	readonly exports: TenantDataExport[] = [];
	async save(dataExport: TenantDataExport) {
		const index = this.exports.findIndex((row) => row.id === dataExport.id);
		if (index === -1) this.exports.push(dataExport);
		else this.exports[index] = dataExport;
	}
	async findById(tenantId: string, id: string) {
		return (
			this.exports.find((row) => row.tenantId === tenantId && row.id === id) ??
			null
		);
	}
	async listByTenant(tenantId: string) {
		return this.exports
			.filter((row) => row.tenantId === tenantId)
			.sort((a, b) => a.requestedAtIso.localeCompare(b.requestedAtIso));
	}
}

const belongsTo = (table: string, row: TenantDataRow, tenantId: string) =>
	row.tenant_id === tenantId || (table === "tenants" && row.id === tenantId);

export class InMemoryTenantData implements TenantDataRepository {
	readonly deletedTenantIds: string[] = [];
	constructor(
		private readonly tables: Record<string, TenantDataRow[]>,
		private readonly failingTenantId: string | null = null,
	) {}
	async listRows(tenantId: string, table: string) {
		return (this.tables[table] ?? [])
			.filter((row) => belongsTo(table, row, tenantId))
			.map((row) => ({ ...row }));
	}
	async listObjectKeys(tenantId: string) {
		const keys: string[] = [];
		for (const { table, columns } of TENANT_STORED_OBJECT_COLUMNS)
			for (const row of this.tables[table] ?? [])
				if (belongsTo(table, row, tenantId))
					for (const column of columns)
						if (typeof row[column] === "string") keys.push(row[column]);
		return keys;
	}
	async listUnfinishedRecordingUploads(tenantId: string) {
		return (this.tables.meeting_recording_uploads ?? [])
			.filter((row) => belongsTo("meeting_recording_uploads", row, tenantId))
			.filter((row) => row.completed === 0)
			.map((row) => ({
				objectKey: String(row.object_key),
				uploadId: String(row.upload_id),
			}));
	}
	async deleteAllRows(tenantId: string) {
		if (this.failingTenantId === tenantId)
			throw new Error(`delete failed for ${tenantId}`);
		for (const table of Object.keys(this.tables))
			this.tables[table] = (this.tables[table] ?? []).filter(
				(row) => !belongsTo(table, row, tenantId),
			);
		this.deletedTenantIds.push(tenantId);
	}
	rowsOf(table: string) {
		return this.tables[table] ?? [];
	}
	async listUserEmails(tenantId: string) {
		return [
			...new Set(
				(this.tables.users ?? [])
					.filter((row) => row.tenant_id === tenantId)
					.flatMap((row) =>
						typeof row.email === "string" ? [row.email.toLowerCase()] : [],
					),
			),
		];
	}
	async listUserEmailsOfOtherTenants(tenantId: string, emails: string[]) {
		const wanted = new Set(emails.map((email) => email.toLowerCase()));
		return [
			...new Set(
				(this.tables.users ?? [])
					.filter((row) => row.tenant_id !== tenantId)
					.flatMap((row) =>
						typeof row.email === "string" ? [row.email.toLowerCase()] : [],
					)
					.filter((email) => wanted.has(email)),
			),
		];
	}
}

export class InMemoryUserEmailVerificationRepository
	implements UserEmailVerificationRepository
{
	constructor(
		readonly rows: UserEmailVerification[] = [],
		private readonly failingEmails: string[] = [],
	) {}
	async findLatestByEmail(email: string) {
		const matches = this.rows
			.filter((row) => row.email.toLowerCase() === email.toLowerCase())
			.sort((a, b) => b.lastSentAtIso.localeCompare(a.lastSentAtIso));
		return matches[0] ?? null;
	}
	async save(verification: UserEmailVerification) {
		const index = this.rows.findIndex((row) => row.id === verification.id);
		if (index === -1) this.rows.push(verification);
		else this.rows[index] = verification;
	}
	async markUsed(id: string, usedAtIso: string) {
		const index = this.rows.findIndex((row) => row.id === id);
		const row = this.rows[index];
		if (!row || row.usedAtIso !== null) return false;
		this.rows[index] = { ...row, usedAtIso };
		return true;
	}
	async recordFailedAttempt(id: string, maxFailedAttemptCount: number) {
		const index = this.rows.findIndex((row) => row.id === id);
		const row = this.rows[index];
		if (
			!row ||
			row.usedAtIso !== null ||
			row.failedAttemptCount >= maxFailedAttemptCount
		)
			return null;
		const failedAttemptCount = row.failedAttemptCount + 1;
		this.rows[index] = { ...row, failedAttemptCount };
		return failedAttemptCount;
	}
	async deleteByEmails(emails: string[]) {
		const wanted = new Set(emails.map((email) => email.toLowerCase()));
		const failing = this.failingEmails.map((email) => email.toLowerCase());
		for (const email of wanted)
			if (failing.includes(email))
				throw new Error(`delete failed for ${email}`);
		this.rows.splice(
			0,
			this.rows.length,
			...this.rows.filter((row) => !wanted.has(row.email.toLowerCase())),
		);
	}
	async deleteExpiredWithoutSignUpBefore(cutoffIso: string) {
		this.rows.splice(
			0,
			this.rows.length,
			...this.rows.filter(
				(row) => !(row.signedUpAtIso === null && row.expiresAtIso <= cutoffIso),
			),
		);
	}
}

export class InMemoryOperatorErrorStateRepository
	implements OperatorErrorStateRepository
{
	readonly firstOccurredAtIsoByKind = new Map<string, string>();
	readonly countsByKind = new Map<string, Map<string, number>>();
	async recordOccurrence(occurrence: OperatorErrorOccurrence) {
		const isFirstOfKind = !this.firstOccurredAtIsoByKind.has(occurrence.kind);
		if (isFirstOfKind)
			this.firstOccurredAtIsoByKind.set(
				occurrence.kind,
				occurrence.occurredAtIso,
			);
		const counts = this.countsByKind.get(occurrence.kind) ?? new Map();
		counts.set(occurrence.utcDate, (counts.get(occurrence.utcDate) ?? 0) + 1);
		this.countsByKind.set(occurrence.kind, counts);
		return { isFirstOfKind };
	}
	async listCountsBefore(kind: string, utcDate: string) {
		const counts = this.countsByKind.get(kind) ?? new Map<string, number>();
		return [...counts]
			.filter(([date]) => date < utcDate)
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([date, count]) => ({ utcDate: date, count }));
	}
	async subtractCount(kind: string, utcDate: string, count: number) {
		const counts = this.countsByKind.get(kind) ?? new Map<string, number>();
		const left = (counts.get(utcDate) ?? 0) - count;
		if (left > 0) counts.set(utcDate, left);
		else counts.delete(utcDate);
	}
	async listKinds() {
		return [...this.firstOccurredAtIsoByKind.keys()].sort();
	}
}
