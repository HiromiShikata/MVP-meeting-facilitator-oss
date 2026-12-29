import type { UserRoleGrant } from "../../../domain/entity/UserRoleGrant";
import type { UserRoleGrantRepository } from "../../../domain/usecase/adapter-interface/repository";
import type { D1RepositoryDatabase } from "./D1RepositoryDatabase";
type DB = D1RepositoryDatabase;
type Row = {
	user_id: string;
	tenant_id: string;
	role_id: string;
	viewable_organization_ids_json: string;
	include_children: number;
};
const map = (r: Row): UserRoleGrant => ({
	userId: r.user_id,
	roleId: r.role_id,
	viewableOrganizationIds: JSON.parse(
		r.viewable_organization_ids_json,
	) as string[],
	includeChildren: Boolean(r.include_children),
});
export class D1UserRoleGrantRepository implements UserRoleGrantRepository {
	constructor(private readonly db: DB) {}
	async listByUser(id: string) {
		const first = await this.db
			.prepare(
				"SELECT user_id,tenant_id,role_id,viewable_organization_ids_json,include_children FROM user_role_grants WHERE user_id = ?",
			)
			.bind(id)
			.all<Row>();
		const tenant = first.results[0]?.tenant_id;
		if (!tenant) return [];
		const x = await this.db
			.prepare(
				"SELECT user_id,tenant_id,role_id,viewable_organization_ids_json,include_children FROM user_role_grants WHERE user_id = ? AND tenant_id = ?",
			)
			.bind(id, tenant)
			.all<Row>();
		return x.results.map(map);
	}
	async replaceByUser(id: string, gs: UserRoleGrant[]) {
		const existing = await this.db
			.prepare("SELECT tenant_id FROM user_role_grants WHERE user_id = ?")
			.bind(id)
			.first<Row>();
		if (existing)
			await this.db
				.prepare(
					"DELETE FROM user_role_grants WHERE user_id = ? AND tenant_id = ?",
				)
				.bind(id, existing.tenant_id)
				.run();
		for (const g of gs)
			await this.db
				.prepare(
					"INSERT INTO user_role_grants (user_id,tenant_id,role_id,viewable_organization_ids_json,include_children) SELECT ?,tenant_id,?,?,? FROM users WHERE id = ?",
				)
				.bind(
					id,
					g.roleId,
					JSON.stringify(g.viewableOrganizationIds),
					g.includeChildren ? 1 : 0,
					id,
				)
				.run();
	}
	async deleteByRole(roleId: string) {
		await this.db
			.prepare("DELETE FROM user_role_grants WHERE role_id = ?")
			.bind(roleId)
			.run();
	}
}
