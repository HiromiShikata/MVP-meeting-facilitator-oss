import { describe, expect, it } from "vitest";
import { UserRoleGrantReplace } from "./UserRoleGrantReplace";
import {
	InMemoryRoleRepository,
	InMemoryUserRepository,
	InMemoryUserRoleGrantRepository,
} from "./testing/inMemoryRepositories";
import type { User } from "../entity/User";
import type { Role } from "../entity/Role";

const user: User = {
	id: "u1",
	tenantId: "t1",
	name: "A",
	email: "aoyama.hanako@platform.example",
	organizationId: "own",
	status: "active",
	passwordHash: null,
};
const role: Role = {
	id: "r1",
	tenantId: "t1",
	name: "Viewer",
	fixed: null,
	permissions: [],
};

describe("UserRoleGrantReplace", () => {
	it.each([
		["userNotFound", "missing", "r1"],
		["roleNotFound", "u1", "missing"],
	])(
		"returns %s and does not replace grants",
		async (reason, userId, roleId) => {
			const grants = new InMemoryUserRoleGrantRepository([
				{
					userId: "u1",
					roleId: "r1",
					viewableOrganizationIds: ["old"],
					includeChildren: false,
				},
			]);
			expect(
				await UserRoleGrantReplace(
					{
						users: new InMemoryUserRepository([user]),
						roles: new InMemoryRoleRepository([role]),
						grants,
					},
					{
						tenantId: "t1",
						userId,
						grants: [
							{ roleId, viewableOrganizationIds: [], includeChildren: false },
						],
					},
				),
			).toEqual({ ok: false, reason });
			expect(await grants.listByUser("u1")).toEqual([
				{
					userId: "u1",
					roleId: "r1",
					viewableOrganizationIds: ["old"],
					includeChildren: false,
				},
			]);
		},
	);
	it("rejects a role from another tenant and stores each viewable set exactly", async () => {
		const grants = new InMemoryUserRoleGrantRepository();
		const roles = new InMemoryRoleRepository([
			role,
			{ ...role, id: "other", tenantId: "other" },
		]);
		expect(
			await UserRoleGrantReplace(
				{ users: new InMemoryUserRepository([user]), roles, grants },
				{
					tenantId: "t1",
					userId: "u1",
					grants: [
						{
							roleId: "other",
							viewableOrganizationIds: [],
							includeChildren: false,
						},
					],
				},
			),
		).toEqual({ ok: false, reason: "roleNotFound" });
		expect(
			await UserRoleGrantReplace(
				{ users: new InMemoryUserRepository([user]), roles, grants },
				{
					tenantId: "t1",
					userId: "u1",
					grants: [
						{
							roleId: "r1",
							viewableOrganizationIds: ["viewed"],
							includeChildren: true,
						},
					],
				},
			),
		).toEqual({ ok: true });
		expect(await grants.listByUser("u1")).toEqual([
			{
				userId: "u1",
				roleId: "r1",
				viewableOrganizationIds: ["viewed"],
				includeChildren: true,
			},
		]);
		expect(
			(await grants.listByUser("u1"))[0].viewableOrganizationIds,
		).not.toContain("own");
	});
});
