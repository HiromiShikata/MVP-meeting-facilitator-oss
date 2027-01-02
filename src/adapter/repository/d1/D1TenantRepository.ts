import type { Tenant } from "../../../domain/entity/Tenant";
import type { TenantRepository } from "../../../domain/usecase/adapter-interface/repository";
type DB = {
	prepare(query: string): {
		bind(...values: unknown[]): {
			all<T>(): Promise<{ results: T[] }>;
			first<T>(): Promise<T | null>;
			run(): Promise<unknown>;
		};
	};
};
type Row = {
	id: string;
	slug: string;
	company_name: string;
	retention_days: number | null;
	mail_domain: string | null;
	status: Tenant["status"];
	stopped_at_iso?: string | null;
};
const map = (r: Row): Tenant =>
	({
		id: r.id,
		slug: r.slug,
		companyName: r.company_name,
		...(r.retention_days === undefined
			? {}
			: { retentionDays: r.retention_days }),
		mailDomain: r.mail_domain ?? null,
		status: r.status,
		...(r.stopped_at_iso ? { stoppedAtIso: r.stopped_at_iso } : {}),
	}) as Tenant;
export class D1TenantRepository implements TenantRepository {
	constructor(private readonly db: DB) {}
	async list() {
		const x = await this.db
			.prepare(
				"SELECT id,slug,company_name,retention_days,mail_domain,status,stopped_at_iso FROM tenants ORDER BY id",
			)
			.bind()
			.all();
		return x.results.map((row) => map(row as Row));
	}
	async findBySlug(slug: string) {
		const first = await this.db
			.prepare(
				"SELECT id,slug,company_name,retention_days,mail_domain,status,stopped_at_iso FROM tenants WHERE slug = ?",
			)
			.bind(slug)
			.first<Row>();
		if (!first) return null;
		const row = await this.db
			.prepare(
				"SELECT id,slug,company_name,retention_days,mail_domain,status,stopped_at_iso FROM tenants WHERE slug = ? AND id = ? /* tenant_id scope */",
			)
			.bind(slug, first.id)
			.first<Row>();
		return row ? map(row) : null;
	}
	async findById(tenantId: string) {
		const row = await this.db
			.prepare(
				"SELECT id,slug,company_name,retention_days,mail_domain,status,stopped_at_iso FROM tenants WHERE id = ?",
			)
			.bind(tenantId)
			.first<Row>();
		return row ? map(row) : null;
	}
	async save(t: Tenant) {
		await this.db
			.prepare(
				"INSERT INTO tenants (id,slug,company_name,retention_days,mail_domain,status,created_at,stopped_at_iso) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET slug=excluded.slug,company_name=excluded.company_name,retention_days=excluded.retention_days,mail_domain=excluded.mail_domain,status=excluded.status,stopped_at_iso=excluded.stopped_at_iso",
			)
			.bind(
				t.id,
				t.slug,
				t.companyName,
				t.retentionDays,
				t.mailDomain ?? null,
				t.status,
				new Date().toISOString(),
				t.stoppedAtIso ?? null,
			)
			.run();
	}
}
