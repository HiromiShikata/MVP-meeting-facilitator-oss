import type { Organization } from "../../../domain/entity/Organization";
import type { OrganizationRepository } from "../../../domain/usecase/adapter-interface/repository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";
type DB = D1RepositoryDatabase;
type Row = {
	id: string;
	tenant_id: string;
	name: string;
	parent_id: string | null;
};
const map = (r: Row): Organization => ({
	id: r.id,
	tenantId: r.tenant_id,
	name: r.name,
	parentId: r.parent_id ?? null,
});
export class D1OrganizationRepository implements OrganizationRepository {
	constructor(private readonly db: DB) {}
	async listByTenant(t: string) {
		const x = await this.db
			.prepare(
				"SELECT id,tenant_id,name,parent_id FROM organizations WHERE tenant_id = ? ORDER BY id",
			)
			.bind(t)
			.all<Row>();
		return x.results.map(map);
	}
	async replaceAllByTenant(t: string, os: Organization[]) {
		await this.db
			.prepare("DELETE FROM organizations WHERE tenant_id = ?")
			.bind(t)
			.run();
		for (const o of os)
			await this.db
				.prepare(
					"INSERT INTO organizations (id,tenant_id,name,parent_id) VALUES (?,?,?,?)",
				)
				.bind(o.id, o.tenantId, o.name, o.parentId)
				.run();
	}
}
