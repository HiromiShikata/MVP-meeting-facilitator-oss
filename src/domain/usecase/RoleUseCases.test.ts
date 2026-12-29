import { describe, expect, it } from "vitest";
import { RoleCreate } from "./RoleCreate";
import { RolePermissionUpdate } from "./RolePermissionUpdate";
import { RoleDelete } from "./RoleDelete";
import {
	InMemoryRoleRepository,
	InMemoryUserRoleGrantRepository,
} from "./testing/inMemoryRepositories";
import type { Role } from "../entity/Role";

const role = (overrides: Partial<Role> = {}): Role => ({
	id: "r1",
	tenantId: "t1",
	name: "会議記録閲覧",
	fixed: null,
	permissions: ["manageRoles"],
	...overrides,
});
const valid = ["manageRoles"] as const;

describe("RoleCreate", () => {
	it.each([
		["nameEmpty", ""],
		["nameDuplicated", "会議記録閲覧"],
		["unknownPermission", "New"],
	])("returns %s", async (reason, name) => {
		const roles = new InMemoryRoleRepository(
			name === "会議記録閲覧" ? [role()] : [],
		);
		expect(
			await RoleCreate(
				{ roles },
				{
					tenantId: "t1",
					name,
					permissions: name === "New" ? ["not-a-permission"] : [...valid],
				},
			),
		).toEqual({ ok: false, reason });
	});
	it("creates a role and keeps tenants isolated", async () => {
		const roles = new InMemoryRoleRepository([
			role({ id: "other-role", tenantId: "other", name: "会議記録閲覧" }),
		]);
		const result = await RoleCreate(
			{ roles },
			{ tenantId: "t1", name: "会議記録閲覧", permissions: [...valid] },
		);
		expect(result.ok).toBe(true);
		expect((await roles.listByTenant("other"))[0].id).toBe("other-role");
	});
});

describe("RolePermissionUpdate", () => {
	it.each([
		["roleNotFound", "missing", ["manageRoles"]],
		["fixedRoleCannotChange", "owner", ["manageRoles"]],
		["unknownPermission", "r1", ["nope"]],
	])("returns %s", async (reason, roleId, permissions) => {
		const roles = new InMemoryRoleRepository([
			role({ id: "owner", fixed: "owner" }),
			role(),
		]);
		expect(
			await RolePermissionUpdate(
				{ roles },
				{ tenantId: "t1", roleId, permissions },
			),
		).toEqual({ ok: false, reason });
	});
	it("updates a mutable role and cannot cross tenants", async () => {
		const roles = new InMemoryRoleRepository([
			role(),
			role({ id: "other", tenantId: "other" }),
		]);
		expect(
			await RolePermissionUpdate(
				{ roles },
				{ tenantId: "t1", roleId: "r1", permissions: ["inviteAndManageUsers"] },
			),
		).toEqual({ ok: true });
		expect((await roles.findById("r1"))?.permissions).toEqual([
			"inviteAndManageUsers",
		]);
		expect(
			await RolePermissionUpdate(
				{ roles },
				{ tenantId: "t1", roleId: "other", permissions: [] },
			),
		).toEqual({ ok: false, reason: "roleNotFound" });
	});
});

describe("RoleDelete", () => {
	it.each([
		["roleNotFound", "missing"],
		["fixedRoleCannotDelete", "owner"],
	])("returns %s", async (reason, roleId) => {
		const roles = new InMemoryRoleRepository([
			role({ id: "owner", fixed: "owner" }),
		]);
		expect(
			await RoleDelete(
				{ roles, grants: new InMemoryUserRoleGrantRepository() },
				{ tenantId: "t1", roleId },
			),
		).toEqual({ ok: false, reason });
	});
	it("deletes a mutable role and removes its grants", async () => {
		const roles = new InMemoryRoleRepository([role()]);
		const grants = new InMemoryUserRoleGrantRepository([
			{
				userId: "u1",
				roleId: "r1",
				viewableOrganizationIds: [],
				includeChildren: false,
			},
		]);
		expect(
			await RoleDelete({ roles, grants }, { tenantId: "t1", roleId: "r1" }),
		).toEqual({ ok: true });
		expect(await roles.findById("r1")).toBeNull();
		expect(await grants.listByUser("u1")).toEqual([]);
	});
});
