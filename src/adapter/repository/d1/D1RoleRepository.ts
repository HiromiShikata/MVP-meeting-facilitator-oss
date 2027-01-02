import type { Role } from "../../../domain/entity/Role";
import type { RoleRepository } from "../../../domain/usecase/adapter-interface/repository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";
type DB = D1RepositoryDatabase;
type Row = {
	id: string;
	tenant_id: string;
	name: string;
	fixed: Role["fixed"];
	permissions_json: string;
};
const map = (r: Row): Role => ({
	id: r.id,
	tenantId: r.tenant_id,
	name: r.name,
	fixed: r.fixed ?? null,
	permissions: JSON.parse(r.permissions_json) as Role["permissions"],
});
export class D1RoleRepository implements RoleRepository {
	constructor(private readonly db: DB) {}
	async listByTenant(t: string) {
		const x = await this.db
			.prepare(
				"SELECT id,tenant_id,name,fixed,permissions_json FROM roles WHERE tenant_id = ? ORDER BY id",
			)
			.bind(t)
			.all<Row>();
		return x.results.map(map);
	}
	async findById(id: string) {
		const r = await this.db
			.prepare(
				"SELECT id,tenant_id,name,fixed,permissions_json FROM roles WHERE id = ?",
			)
			.bind(id)
			.first<Row>();
		return r ? map(r) : null;
	}
	async save(r: Role) {
		await this.db
			.prepare(
				"INSERT INTO roles (id,tenant_id,name,fixed,permissions_json) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,fixed=excluded.fixed,permissions_json=excluded.permissions_json",
			)
			.bind(r.id, r.tenantId, r.name, r.fixed, JSON.stringify(r.permissions))
			.run();
	}
	async delete(id: string) {
		await this.db.prepare("DELETE FROM roles WHERE id = ?").bind(id).run();
	}
}
