import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Invitation } from "../../../domain/entity/Invitation";
import type { Organization } from "../../../domain/entity/Organization";
import type { Role } from "../../../domain/entity/Role";
import type { Session } from "../../../domain/entity/Session";
import type { Tenant } from "../../../domain/entity/Tenant";
import type { User } from "../../../domain/entity/User";
import type { UserRoleGrant } from "../../../domain/entity/UserRoleGrant";
import { D1InvitationRepository } from "./D1InvitationRepository";
import { D1OperatorErrorStateRepository } from "./D1OperatorErrorStateRepository";
import { D1OrganizationRepository } from "./D1OrganizationRepository";
import { D1RoleRepository } from "./D1RoleRepository";
import { D1SessionRepository } from "./D1SessionRepository";
import { D1TenantRepository } from "./D1TenantRepository";
import { D1UserRepository } from "./D1UserRepository";
import { D1UserRoleGrantRepository } from "./D1UserRoleGrantRepository";
import type {
	D1RepositoryDatabase,
	D1RepositoryStatement,
} from "./D1RepositoryDatabase";

class SqliteD1Database implements D1RepositoryDatabase {
	constructor(private readonly database: DatabaseSync) {}

	prepare(query: string): D1RepositoryStatement {
		const statement = this.database.prepare(query);
		let values: unknown[] = [];
		const bound: D1RepositoryStatement = {
			bind: (...args: unknown[]) => {
				values = args;
				return bound;
			},
			all: async <T = Record<string, unknown>>() => ({
				results: statement.all(...values) as T[],
			}),
			first: async <T = Record<string, unknown>>() =>
				(statement.get(...values) as T | undefined) ?? null,
			run: async () => statement.run(...values),
		};
		return bound;
	}
}

const createDatabase = () => {
	const database = new DatabaseSync(":memory:");
	for (const migration of readdirSync(resolve(process.cwd(), "migrations"))
		.filter((file) => file.endsWith(".sql"))
		.sort())
		database.exec(
			readFileSync(resolve(process.cwd(), "migrations", migration), "utf8"),
		);
	return { database, repositoryDatabase: new SqliteD1Database(database) };
};

describe("fresh D1 migrations", () => {
	it("supports all foundation repository save and read round trips", async () => {
		const { database, repositoryDatabase } = createDatabase();
		try {
			const tenant: Tenant = {
				id: "tenant-kakuu",
				slug: "kakuu",
				companyName: "架空商事株式会社",
				mailDomain: null,
				retentionDays: 90,
				status: "active",
			};
			const organization: Organization = {
				id: "organization-root",
				tenantId: tenant.id,
				name: "架空商事株式会社",
				parentId: null,
			};
			const user: User = {
				id: "user-aoyama",
				tenantId: tenant.id,
				name: "青山花子",
				email: "aoyama.hanako@platform.example",
				organizationId: organization.id,
				status: "active",
				passwordHash: "hash",
			};
			const role: Role = {
				id: "role-owner",
				tenantId: tenant.id,
				name: "Owner",
				fixed: "owner",
				permissions: [],
			};
			const grant: UserRoleGrant = {
				userId: user.id,
				roleId: role.id,
				viewableOrganizationIds: [organization.id],
				includeChildren: true,
			};
			const session: Session = {
				tokenHash: "session-hash",
				userId: user.id,
				tenantId: tenant.id,
				expiresAtIso: "2027-01-01T00:00:00.000Z",
			};
			const invitation: Invitation = {
				tokenHash: "invitation-hash",
				tenantId: tenant.id,
				email: "shiraishi.misaki@kakuu.example",
				roleIds: [role.id],
				expiresAtIso: "2027-01-01T00:00:00.000Z",
				acceptedAtIso: null,
			};

			const tenantRepository = new D1TenantRepository(repositoryDatabase);
			const organizationRepository = new D1OrganizationRepository(
				repositoryDatabase,
			);
			const userRepository = new D1UserRepository(repositoryDatabase);
			const roleRepository = new D1RoleRepository(repositoryDatabase);
			const grantRepository = new D1UserRoleGrantRepository(repositoryDatabase);
			const sessionRepository = new D1SessionRepository(repositoryDatabase);
			const invitationRepository = new D1InvitationRepository(
				repositoryDatabase,
			);

			await tenantRepository.save(tenant);
			await organizationRepository.replaceAllByTenant(tenant.id, [
				organization,
			]);
			await userRepository.save(user);
			await roleRepository.save(role);
			await grantRepository.replaceByUser(user.id, [grant]);
			await sessionRepository.save(session);
			await invitationRepository.save(invitation);

			expect(await tenantRepository.findBySlug(tenant.slug)).toEqual(tenant);
			expect(await organizationRepository.listByTenant(tenant.id)).toEqual([
				organization,
			]);
			expect(await userRepository.findById(user.id)).toEqual(user);
			expect(await roleRepository.findById(role.id)).toEqual(role);
			expect(await grantRepository.listByUser(user.id)).toEqual([grant]);
			expect(
				await sessionRepository.findByTokenHash(session.tokenHash),
			).toEqual(session);
			expect(
				await invitationRepository.findByTokenHash(invitation.tokenHash),
			).toEqual(invitation);

			const acceptedInvitation = {
				...invitation,
				acceptedAtIso: "2026-12-25T00:00:00.000Z",
			};
			await invitationRepository.save(acceptedInvitation);
			expect(
				await invitationRepository.findByTokenHash(invitation.tokenHash),
			).toEqual(acceptedInvitation);
		} finally {
			database.close();
		}
	});
});

describe("D1OperatorErrorStateRepository", () => {
	it("adds occurrences atomically, reports the first of each kind once, takes only past days, and lists kinds", async () => {
		const { database, repositoryDatabase } = createDatabase();
		try {
			const repository = new D1OperatorErrorStateRepository(repositoryDatabase);
			const kind = "POST /api/tenant/data-exports TypeError";
			const occurrences = await Promise.all(
				Array.from({ length: 20 }, (_, index) =>
					repository.recordOccurrence({
						kind,
						occurredAtIso: `2026-12-27T00:00:${String(index).padStart(2, "0")}.000Z`,
						utcDate: "2026-12-27",
					}),
				),
			);
			expect(
				occurrences.filter((occurrence) => occurrence.isFirstOfKind),
			).toHaveLength(1);
			expect(
				await repository.recordOccurrence({
					kind,
					occurredAtIso: "2026-12-28T01:00:00.000Z",
					utcDate: "2026-12-28",
				}),
			).toEqual({ isFirstOfKind: false });
			await repository.recordOccurrence({
				kind: "GET /api/tenant/audit-logs Error",
				occurredAtIso: "2026-12-27T02:00:00.000Z",
				utcDate: "2026-12-27",
			});

			expect(await repository.listCountsBefore(kind, "2026-12-28")).toEqual([
				{ utcDate: "2026-12-27", count: 20 },
			]);
			await repository.recordOccurrence({
				kind,
				occurredAtIso: "2026-12-27T03:00:00.000Z",
				utcDate: "2026-12-27",
			});
			await repository.subtractCount(kind, "2026-12-27", 20);
			expect(await repository.listCountsBefore(kind, "2026-12-28")).toEqual([
				{ utcDate: "2026-12-27", count: 1 },
			]);
			await repository.subtractCount(kind, "2026-12-27", 1);
			expect(await repository.listCountsBefore(kind, "2026-12-28")).toEqual([]);
			expect(await repository.listKinds()).toEqual([
				"GET /api/tenant/audit-logs Error",
				kind,
			]);
		} finally {
			database.close();
		}
	});
});
