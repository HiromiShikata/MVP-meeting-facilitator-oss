import {
	assertOneAccountPerTenant,
	normalizeEmailAddress,
} from "../../../domain/entity/EmailAddress";
import type { User } from "../../../domain/entity/User";
import type { UserRepository } from "../../../domain/usecase/adapter-interface/repository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";
type DB = D1RepositoryDatabase;
type Row = {
	id: string;
	tenant_id: string;
	name: string;
	email: string;
	organization_id: string | null;
	status: User["status"];
	password_hash: string | null;
};
const map = (r: Row): User => ({
	id: r.id,
	tenantId: r.tenant_id,
	name: r.name,
	email: r.email,
	organizationId: r.organization_id ?? null,
	status: r.status,
	passwordHash: r.password_hash ?? null,
});
export class D1UserRepository implements UserRepository {
	constructor(private readonly db: DB) {}
	async findByTenantAndEmail(tenantId: string, email: string) {
		const r = await this.db
			.prepare(
				"SELECT id, tenant_id, name, email, organization_id, status, password_hash FROM users WHERE tenant_id = ? AND LOWER(email) = ? ORDER BY id",
			)
			.bind(tenantId, normalizeEmailAddress(email))
			.all<Row>();
		const users = r.results.map(map);
		assertOneAccountPerTenant(users);
		return users[0] ?? null;
	}
	async findAllByEmail(email: string) {
		const r = await this.db
			.prepare(
				"SELECT id, tenant_id, name, email, organization_id, status, password_hash FROM users WHERE LOWER(email) = ? ORDER BY id",
			)
			.bind(normalizeEmailAddress(email))
			.all<Row>();
		const users = r.results.map(map);
		assertOneAccountPerTenant(users);
		return users;
	}
	async findById(userId: string) {
		const r = await this.db
			.prepare(
				"SELECT id, tenant_id, name, email, organization_id, status, password_hash FROM users WHERE id = ?",
			)
			.bind(userId)
			.first<Row>();
		return r ? map(r) : null;
	}
	async listByTenant(tenantId: string) {
		const r = await this.db
			.prepare(
				"SELECT id, tenant_id, name, email, organization_id, status, password_hash FROM users WHERE tenant_id = ? ORDER BY created_at, id",
			)
			.bind(tenantId)
			.all<Row>();
		return r.results.map(map);
	}
	async save(user: User) {
		await this.db
			.prepare(
				"INSERT INTO users (id, tenant_id, name, email, organization_id, status, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ? ) ON CONFLICT(id) DO UPDATE SET name=excluded.name, email=excluded.email, organization_id=excluded.organization_id, status=excluded.status, password_hash=excluded.password_hash",
			)
			.bind(
				user.id,
				user.tenantId,
				user.name,
				user.email,
				user.organizationId,
				user.status,
				user.passwordHash,
				new Date().toISOString(),
			)
			.run();
	}
}
