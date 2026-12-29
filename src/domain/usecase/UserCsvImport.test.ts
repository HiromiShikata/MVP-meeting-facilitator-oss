import { describe, expect, it } from "vitest";
import { UserCsvImport } from "./UserCsvImport";
import {
	InMemoryOrganizationRepository,
	InMemoryRoleRepository,
	InMemoryUserRepository,
	InMemoryUserRoleGrantRepository,
	FixedClock,
} from "./testing/inMemoryRepositories";
import type { Organization } from "../entity/Organization";
import type { Role } from "../entity/Role";
import type { User } from "../entity/User";

const orgs: Organization[] = [
	{ id: "o1", tenantId: "t1", name: "架空商事株式会社", parentId: null },
	{ id: "o2", tenantId: "t1", name: "開発", parentId: "o1" },
];
const roles: Role[] = [
	{
		id: "r1",
		tenantId: "t1",
		name: "Owner",
		fixed: null,
		permissions: ["manageRoles"],
	},
];
const csv =
	"氏名,メール,所属の組織名,ロール名,見られる組織名\n青山花子,aoyama.hanako@platform.example,架空商事株式会社,Owner,開発";
const deps = (users: User[] = []) => ({
	users: new InMemoryUserRepository(users),
	organizations: new InMemoryOrganizationRepository(orgs),
	roles: new InMemoryRoleRepository(roles),
	grants: new InMemoryUserRoleGrantRepository(),
	clock: new FixedClock("2026-01-01T00:00:00.000Z"),
});

describe("UserCsvImport", () => {
	it.each([
		["parse error", "bad header", 1],
		[
			"unknown organization",
			"氏名,メール,所属の組織名,ロール名,見られる組織名\n白石美咲,aoyama.hanako@platform.example,存在しない組織,Owner,",
			2,
		],
		[
			"unknown role",
			"氏名,メール,所属の組織名,ロール名,見られる組織名\n白石美咲,aoyama.hanako@platform.example,架空商事株式会社,存在しないロール,",
			2,
		],
		[
			"unknown viewable organization",
			"氏名,メール,所属の組織名,ロール名,見られる組織名\n白石美咲,aoyama.hanako@platform.example,架空商事株式会社,Owner,存在しない組織",
			2,
		],
	])(
		"returns errors for %s and saves nothing",
		async (_label, csvText, line) => {
			const d = deps();
			const result = await UserCsvImport(d, { tenantId: "t1", csvText });
			expect(result.ok).toBe(false);
			if (!result.ok)
				expect(result.errors.some((error) => error.line === line)).toBe(true);
			expect(await d.users.listByTenant("t1")).toEqual([]);
		},
	);
	it("creates users and grants with resolved viewable organizations", async () => {
		const d = deps();
		const result = await UserCsvImport(d, { tenantId: "t1", csvText: csv });
		expect(result).toEqual({ ok: true, createdCount: 1, updatedCount: 0 });
		const created = (await d.users.listByTenant("t1"))[0];
		expect(await d.grants.listByUser(created.id)).toEqual([
			{
				userId: created.id,
				roleId: "r1",
				viewableOrganizationIds: ["o2"],
				includeChildren: false,
			},
		]);
	});
	it("updates an existing same-tenant email instead of creating", async () => {
		const d = deps([
			{
				id: "u1",
				tenantId: "t1",
				name: "青山花子",
				email: "aoyama.hanako@platform.example",
				organizationId: null,
				status: "active",
				passwordHash: "existing",
			},
		]);
		expect(await UserCsvImport(d, { tenantId: "t1", csvText: csv })).toEqual({
			ok: true,
			createdCount: 0,
			updatedCount: 1,
		});
		expect(await d.users.listByTenant("t1")).toHaveLength(1);
		expect((await d.users.findById("u1"))?.name).toBe("青山花子");
	});
	it("does not read or modify another tenant", async () => {
		const d = deps([
			{
				id: "u2",
				tenantId: "other",
				name: "白石美咲",
				email: "aoyama.hanako@platform.example",
				organizationId: null,
				status: "active",
				passwordHash: "existing",
			},
		]);
		expect(
			await UserCsvImport(d, { tenantId: "t1", csvText: csv }),
		).toMatchObject({ ok: true, createdCount: 1 });
		expect((await d.users.listByTenant("other"))[0].name).toBe("白石美咲");
	});
	it("returns one invitation token only for each newly created user", async () => {
		const d = deps([
			{
				id: "u1",
				tenantId: "t1",
				name: "既存",
				email: "aoyama.hanako@platform.example",
				organizationId: null,
				status: "active",
				passwordHash: "existing",
			},
		]);
		const result = await UserCsvImport(d, {
			tenantId: "t1",
			csvText: `${csv}\n新規,new@example.com,架空商事株式会社,Owner,開発`,
		});
		expect(result).toMatchObject({
			ok: true,
			createdCount: 1,
			updatedCount: 1,
			invitationTokens: [expect.any(String)],
		});
	});
});
