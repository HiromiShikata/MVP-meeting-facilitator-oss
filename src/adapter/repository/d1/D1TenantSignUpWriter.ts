import type {
	TenantSignUpRecords,
	TenantSignUpWriter,
} from "../../../domain/usecase/adapter-interface/repository/TenantSignUpWriter";
import { D1MeetingFacilitatorRepository } from "./D1MeetingFacilitatorRepository";
import { D1OrganizationRepository } from "./D1OrganizationRepository";
import { D1RoleRepository } from "./D1RoleRepository";
import { D1TenantRepository } from "./D1TenantRepository";
import { D1UserRepository } from "./D1UserRepository";
import { D1UserRoleGrantRepository } from "./D1UserRoleGrantRepository";
import type {
	D1RepositoryDatabase,
	D1RepositoryStatement,
} from "./D1RepositoryDatabase";
import { D1UserTermsDocumentVersionRepository } from "./D1UserTermsDocumentVersionRepository";

type BatchDatabase = D1RepositoryDatabase & {
	batch(statements: D1RepositoryStatement[]): Promise<unknown>;
};

type Recorded = { query: string; values: unknown[] };

const recordingDatabase = (recorded: Recorded[]): D1RepositoryDatabase => ({
	prepare(query: string): D1RepositoryStatement {
		const statement = (values: unknown[]): D1RepositoryStatement => ({
			bind: (...next: unknown[]) => statement(next),
			all: async <T = Record<string, unknown>>() => ({
				results: [] as T[],
			}),
			first: async <T = Record<string, unknown>>() => null as T | null,
			run: async () => {
				recorded.push({ query, values });
				return { success: true };
			},
		});
		return statement([]);
	},
});

export class D1TenantSignUpWriter implements TenantSignUpWriter {
	constructor(private readonly db: BatchDatabase) {}

	async write(records: TenantSignUpRecords) {
		const recorded: Recorded[] = [];
		const recorder = recordingDatabase(recorded);
		await new D1TenantRepository(recorder).save(records.tenant);
		await new D1OrganizationRepository(recorder).replaceAllByTenant(
			records.tenant.id,
			[records.organization],
		);
		for (const facilitator of records.facilitators)
			await new D1MeetingFacilitatorRepository(recorder).save(facilitator);
		await new D1RoleRepository(recorder).save(records.ownerRole);
		await new D1UserRepository(recorder).save(records.user);
		await new D1UserRoleGrantRepository(recorder).replaceByUser(
			records.user.id,
			[records.userRoleGrant],
		);
		for (const agreement of records.agreements)
			await new D1UserTermsDocumentVersionRepository(recorder).save(agreement);
		await this.db.batch(
			recorded.map(({ query, values }) =>
				this.db.prepare(query).bind(...values),
			),
		);
	}

	async remove(tenantId: string, userId: string) {
		await this.db.batch([
			this.db
				.prepare("DELETE FROM user_terms_document_versions WHERE user_id = ?")
				.bind(userId),
			this.db
				.prepare(
					"DELETE FROM user_role_grants WHERE user_id = ? AND tenant_id = ?",
				)
				.bind(userId, tenantId),
			this.db.prepare("DELETE FROM users WHERE id = ?").bind(userId),
			this.db.prepare("DELETE FROM roles WHERE tenant_id = ?").bind(tenantId),
			this.db
				.prepare("DELETE FROM meeting_facilitators WHERE tenant_id = ?")
				.bind(tenantId),
			this.db
				.prepare("DELETE FROM organizations WHERE tenant_id = ?")
				.bind(tenantId),
			this.db.prepare("DELETE FROM tenants WHERE id = ?").bind(tenantId),
		]);
	}
}
